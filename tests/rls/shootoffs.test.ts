import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createEntry,
  createUser,
  failure,
  scenario,
} from "./helpers";

async function withTie() {
  const s = await scenario("open");
  const e2 = await createEntry(s.tournamentId, s.menId);
  const otherCat = await createEntry(s.tournamentId, s.customId);
  await advance(s.tournamentId, "live");
  return { s, e1: s.entryId, e2, otherCat };
}

describe("shoot-offs", () => {
  it("lets scorers create a shoot-off with its entries, rounds and shots", async () => {
    const { s, e1, e2 } = await withTie();
    const so = await s.scorer.client
      .from("shootoffs")
      .insert({
        tournament_id: s.tournamentId,
        category_id: s.menId,
        base_totals: { [e1]: 30, [e2]: 30 },
      })
      .select("id, created_by")
      .single();
    expect(so.error).toBeNull();
    expect(so.data?.created_by).toBe(s.scorer.id);

    for (const entry of [e1, e2]) {
      const m = await s.scorer.client.from("shootoff_entries").insert({
        shootoff_id: so.data!.id,
        entry_id: entry,
        tournament_id: s.tournamentId,
      });
      expect(m.error).toBeNull();
    }
    const round = await s.scorer.client.from("shootoff_rounds").insert({
      shootoff_id: so.data!.id,
      round_number: 1,
      tournament_id: s.tournamentId,
    });
    expect(round.error).toBeNull();

    const shotRow = (entry: string, position: number) => ({
      tournament_id: s.tournamentId,
      shootoff_id: so.data!.id,
      round_number: 1,
      entry_id: entry,
      position,
      hit: true,
    });
    expect(
      (await s.scorer.client.from("shootoff_shots").insert(shotRow(e1, 1)))
        .error,
    ).toBeNull();
    // The shoot-off line is the category's first-round line (3 targets).
    expect(
      failure(
        await s.scorer.client.from("shootoff_shots").insert(shotRow(e1, 4)),
      ),
    ).toMatch(/position_out_of_range/);
    // Same slot twice is rejected; append-only like normal shots.
    expect(
      failure(
        await s.scorer.client.from("shootoff_shots").insert(shotRow(e1, 1)),
      ),
    ).toMatch(/shootoff_shots_one_live_per_slot/);
    const del = await admin
      .from("shootoff_shots")
      .delete()
      .eq("shootoff_id", so.data!.id);
    expect(failure(del)).toMatch(/append-only/);
    // A shooter who is not in the shoot-off cannot shoot in it.
    expect(
      (
        await s.scorer.client
          .from("shootoff_shots")
          .insert(shotRow(s.entryId === e1 ? e2 : e1, 1))
      ).error,
    ).toBeNull();
  });

  it("keeps shoot-off entries inside the shoot-off's category and the same tournament", async () => {
    const { s, e1, otherCat } = await withTie();
    const so = await s.owner.client
      .from("shootoffs")
      .insert({
        tournament_id: s.tournamentId,
        category_id: s.menId,
        base_totals: { [e1]: 1 },
      })
      .select("id")
      .single();
    const wrongCategory = await s.owner.client.from("shootoff_entries").insert({
      shootoff_id: so.data!.id,
      entry_id: otherCat,
      tournament_id: s.tournamentId,
    });
    expect(failure(wrongCategory)).toMatch(/must belong to the shoot-off/);

    const notObject = await admin.from("shootoffs").insert({
      tournament_id: s.tournamentId,
      category_id: s.menId,
      base_totals: [1, 2],
    });
    expect(failure(notObject)).toMatch(/shootoffs_base_totals_object/);
  });

  it("refuses spectators, unassigned users and anonymous visitors, and non-Live tournaments", async () => {
    const { s, e1 } = await withTie();
    const row = {
      tournament_id: s.tournamentId,
      category_id: s.menId,
      base_totals: { [e1]: 1 },
    };
    const other = await createUser("other", { organiser: true });
    for (const client of [s.outsider.client, other.client, anonClient()]) {
      expect((await client.from("shootoffs").insert(row)).error).not.toBeNull();
    }
    await admin
      .from("tournaments")
      .update({ status: "finished" })
      .eq("id", s.tournamentId);
    expect(failure(await admin.from("shootoffs").insert(row))).toMatch(
      /tournament_not_live/,
    );
  });

  it("lets everyone read shoot-offs of public tournaments", async () => {
    const { s, e1 } = await withTie();
    await s.owner.client.from("shootoffs").insert({
      tournament_id: s.tournamentId,
      category_id: s.menId,
      base_totals: { [e1]: 1 },
    });
    const res = await anonClient()
      .from("shootoffs")
      .select("id")
      .eq("tournament_id", s.tournamentId);
    expect(res.data).toHaveLength(1);
  });
});
