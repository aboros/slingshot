import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createEntry,
  createPlayer,
  scenario,
} from "./helpers";

// M6: what the public WSA, results, print and shooter pages read as `anon`.
describe("anonymous reads for public pages", () => {
  it("reads finished tournaments, WSA rounds, entries and players", async () => {
    const s = await scenario("live");
    await advance(s.tournamentId, "finished");
    const anon = anonClient();
    const t = await anon
      .from("tournaments")
      .select("id, status")
      .eq("id", s.tournamentId)
      .single();
    expect(t.data?.status).toBe("finished");
    const rounds = await anon
      .from("rounds")
      .select("round_number, is_wsa")
      .eq("category_id", s.menId);
    expect(rounds.data).toHaveLength(2);
    const e = await anon
      .from("entries")
      .select("player_id, players(display_name, is_child)")
      .eq("id", s.entryId)
      .single();
    expect(e.error).toBeNull();
    expect(e.data?.players).not.toBeNull();
  });

  it("never exposes the private note or the email through public reads", async () => {
    const s = await scenario("live");
    const anon = anonClient();
    const notes = await anon.from("player_private_notes").select("*");
    expect(notes.data ?? []).toEqual([]);
    const profiles = await anon.from("profiles").select("*");
    expect(profiles.data ?? []).toEqual([]);
    expect(s.tournamentId).toBeTruthy();
  });

  it("keeps children out of public_profiles", async () => {
    const s = await scenario("open");
    const kid = await createPlayer("Kid X", { is_child: true });
    await createEntry(s.tournamentId, s.kidsId, kid);
    const anon = anonClient();
    const r = await anon
      .from("public_profiles")
      .select("player_id")
      .eq("player_id", kid);
    expect(r.data).toEqual([]);
    expect(admin).toBeDefined();
  });
});
