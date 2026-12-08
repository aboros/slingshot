// The legacy importer's database function: atomic, idempotent, service-role
// only, and the imported data reproduces the old app's results.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { convertLegacy } from "../../scripts/import-legacy/convert.ts";
import {
  computeCategoryStats,
  rankEntries,
  type RoundDef,
} from "../../src/rules/index";
import { admin, anonClient, createUser, failure } from "./helpers";

const load = (f: string) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/tomzoon/${f}`, import.meta.url), "utf8"),
  );
const golden = load("golden.json");

describe("import_tournament", () => {
  it("is service-role only", async () => {
    const owner = await createUser("import-denied");
    const { payload } = convertLegacy({
      players: load("players.json"),
      tournament: load("tournament.json"),
      legacyKey: `denied-${randomUUID()}`,
      ownerId: owner.id,
    });
    expect(
      failure(await anonClient().rpc("import_tournament", { payload })),
    ).toMatch(/permission denied|not found|42501/i);
    expect(
      failure(await owner.client.rpc("import_tournament", { payload })),
    ).toMatch(/permission denied|not found|42501/i);
  });

  it("imports once, is idempotent, and reproduces the golden results from the database", async () => {
    const owner = await createUser("import-owner");
    const legacyKey = `golden-${randomUUID()}`;
    const { payload } = convertLegacy({
      players: load("players.json"),
      tournament: load("tournament.json"),
      legacyKey,
      ownerId: owner.id,
    });

    const first = await admin.rpc("import_tournament", { payload });
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({
      status: "imported",
      entries: 31,
      shots: 1275,
    });
    const second = await admin.rpc("import_tournament", { payload });
    expect(second.data).toMatchObject({
      status: "exists",
      tournament_id: first.data.tournament_id,
    });

    const tid = first.data.tournament_id as string;
    const t = await admin
      .from("tournaments")
      .select("status")
      .eq("id", tid)
      .single();
    expect(t.data!.status).toBe("finished");
    expect(
      (
        await admin
          .from("entries")
          .select("id", { count: "exact", head: true })
          .eq("tournament_id", tid)
      ).count,
    ).toBe(31);
    expect(
      (
        await admin
          .from("shots")
          .select("id", { count: "exact", head: true })
          .eq("tournament_id", tid)
      ).count,
    ).toBe(1275);
    // Imported shots have no scoring user; the audit actor is the system.
    expect(
      (
        await admin
          .from("shots")
          .select("id")
          .eq("tournament_id", tid)
          .not("scored_by", "is", null)
      ).data,
    ).toHaveLength(0);

    // Children carry placeholder names and the is_child flag.
    const kids = await admin
      .from("players")
      .select("legacy_id, display_name, is_child")
      .eq("is_child", true)
      .in(
        "legacy_id",
        Object.entries(golden)
          .filter(([, g]) => (g as { category: string }).category === "kids")
          .map(([id]) => id),
      );
    expect(kids.data!.length).toBe(4);
    for (const k of kids.data!)
      expect(k.display_name).toBe(`Kid ${k.legacy_id}`);

    // Read everything back and run the rules module.
    const cats = (
      await admin.from("categories").select("id, kind").eq("tournament_id", tid)
    ).data!;
    const seen = new Set<string>();
    for (const cat of cats) {
      const rounds: RoundDef[] = (
        await admin.from("rounds").select("*").eq("category_id", cat.id)
      ).data!.map((r) => ({
        number: r.round_number,
        targetLine: r.target_line,
        multiplier: r.multiplier,
        isWsa: r.is_wsa,
      }));
      const points = Object.fromEntries(
        (
          await admin
            .from("category_points")
            .select("*")
            .eq("category_id", cat.id)
        ).data!.map((p) => [p.target_type, p.points]),
      );
      const entries = (
        await admin
          .from("entries")
          .select("id, players(legacy_id)")
          .eq("category_id", cat.id)
      ).data! as unknown as { id: string; players: { legacy_id: string } }[];
      // PostgREST caps a response at 1000 rows, so read per entry.
      const inputs = await Promise.all(
        entries.map(async (e) => {
          const rows = (
            await admin
              .from("shots")
              .select("round_number, position, hit, voided_at")
              .eq("entry_id", e.id)
          ).data!;
          return {
            entryId: e.players.legacy_id,
            shots: rows.map((s) => ({
              entryId: e.players.legacy_id,
              round: s.round_number,
              position: s.position,
              hit: s.hit,
              voidedAt: s.voided_at,
            })),
            forfeits: [],
          };
        }),
      );
      for (const r of rankEntries(
        computeCategoryStats(inputs, rounds, points),
      )) {
        const g = golden[r.entryId];
        expect(
          { points: r.points, hits: r.hits, shots: r.shots, rank: r.rank },
          `legacy_id ${r.entryId}`,
        ).toEqual({
          points: g.points,
          hits: g.hits,
          shots: g.shots,
          rank: g.rank,
        });
        seen.add(r.entryId);
      }
    }
    expect(seen.size).toBe(31);
  });

  it("is atomic: a failing import leaves nothing behind", async () => {
    const owner = await createUser("import-atomic");
    const legacyKey = `atomic-${randomUUID()}`;
    const { payload } = convertLegacy({
      players: load("players.json"),
      tournament: load("tournament.json"),
      legacyKey,
      ownerId: owner.id,
    });
    // Break the last category's round line so the failure happens late.
    payload!.categories[2].rounds[0].line = [999];
    expect(
      failure(await admin.rpc("import_tournament", { payload })),
    ).toBeTruthy();
    expect(
      (await admin.from("tournaments").select("id").eq("legacy_key", legacyKey))
        .data,
    ).toHaveLength(0);
  });
});
