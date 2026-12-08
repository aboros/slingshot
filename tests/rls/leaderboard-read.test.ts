import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createEntry,
  scenario,
  setupTournament,
  createUser,
} from "./helpers";

// PRD 8.5 / 11: the public leaderboard reads everything it needs as `anon`.
describe("anonymous leaderboard reads", () => {
  it("reads setup, entries, shots, forfeits and shoot-offs of a live tournament", async () => {
    const s = await scenario("open");
    const e2 = await createEntry(s.tournamentId, s.menId);
    await advance(s.tournamentId, "live");
    await admin.from("shots").insert({
      tournament_id: s.tournamentId,
      entry_id: s.entryId,
      round_number: 1,
      position: 1,
      hit: true,
    });
    await admin.from("forfeits").insert({
      tournament_id: s.tournamentId,
      entry_id: e2,
      round_number: 2,
    });
    const so = await admin
      .from("shootoffs")
      .insert({
        tournament_id: s.tournamentId,
        category_id: s.menId,
        base_totals: {},
      })
      .select("id")
      .single();
    const anon = anonClient();
    for (const [table, col] of [
      ["categories", "tournament_id"],
      ["entries", "tournament_id"],
      ["shots", "tournament_id"],
      ["forfeits", "tournament_id"],
      ["shootoffs", "tournament_id"],
    ] as const) {
      const r = await anon.from(table).select("id").eq(col, s.tournamentId);
      expect(r.error, table).toBeNull();
      expect(r.data!.length, table).toBeGreaterThan(0);
    }
    expect(so.error).toBeNull();
    const rounds = await anon
      .from("rounds")
      .select("round_number")
      .eq("category_id", s.menId);
    expect(rounds.data).toHaveLength(2);
    const names = await anon
      .from("entries")
      .select("players(display_name)")
      .eq("id", s.entryId)
      .single();
    expect(names.data?.players).not.toBeNull();
  });

  it("hides a Draft tournament's setup and entries", async () => {
    const owner = await createUser("owner", { organiser: true });
    const setup = await setupTournament(owner);
    await createEntry(setup.tournamentId, setup.menId);
    const anon = anonClient();
    for (const table of ["categories", "entries", "shots"] as const) {
      const r = await anon
        .from(table)
        .select("*")
        .eq("tournament_id", setup.tournamentId);
      expect(r.data, table).toEqual([]);
    }
  });

  it("loads a 50-shooter tournament's shots in well under a few seconds", async () => {
    const s = await scenario("open");
    const ids = [s.entryId];
    for (let i = 1; i < 50; i++)
      ids.push(await createEntry(s.tournamentId, s.menId));
    await advance(s.tournamentId, "live");
    const rows = ids.flatMap((entry_id) =>
      [1, 2].flatMap((round_number) =>
        [1, 2, 3].map((position) => ({
          tournament_id: s.tournamentId,
          entry_id,
          round_number,
          position,
          hit: position !== 2,
        })),
      ),
    );
    const ins = await admin.from("shots").insert(rows);
    expect(ins.error).toBeNull();
    const anon = anonClient();
    const started = Date.now();
    const r = await anon
      .from("shots")
      .select("id, entry_id, round_number, position, hit")
      .eq("tournament_id", s.tournamentId)
      .is("voided_at", null)
      .limit(1000);
    const elapsed = Date.now() - started;
    expect(r.data).toHaveLength(300);
    expect(elapsed).toBeLessThan(2000);
  }, 60_000);
});
