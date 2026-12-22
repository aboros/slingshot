import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createEntry,
  createPlayer,
  createUser,
  failure,
  setupTournament,
} from "./helpers";

describe("players", () => {
  it("lets organisers and admins create guests, not shooters", async () => {
    const organiser = await createUser("org", { organiser: true });
    const shooter = await createUser("shooter");

    const ok = await organiser.client
      .from("players")
      .insert({ display_name: "Guest A", country: "HU" })
      .select("id, user_id, is_child")
      .single();
    expect(ok.error).toBeNull();
    expect(ok.data).toMatchObject({ user_id: null, is_child: false });

    const denied = await shooter.client
      .from("players")
      .insert({ display_name: "Guest B" });
    expect(denied.error).not.toBeNull();
  });

  it("requires only a display name for a guest, and validates it", async () => {
    const organiser = await createUser("org", { organiser: true });
    const empty = await organiser.client
      .from("players")
      .insert({ display_name: "   " });
    expect(failure(empty)).toMatch(/players_display_name_length/);
    const badCountry = await organiser.client
      .from("players")
      .insert({ display_name: "X", country: "hun" });
    expect(failure(badCountry)).toMatch(/players_country_iso2/);
  });

  it("hides players from the public until they are in a non-draft tournament", async () => {
    const owner = await createUser("owner", { organiser: true });
    const s = await setupTournament(owner);
    const playerId = await createPlayer("Hidden Until Open");
    await createEntry(s.tournamentId, s.menId, playerId);
    const anon = anonClient();

    const before = await anon.from("players").select("id").eq("id", playerId);
    expect(before.data).toEqual([]);

    await advance(s.tournamentId, "open");
    const after = await anon.from("players").select("id").eq("id", playerId);
    expect(after.data).toEqual([{ id: playerId }]);

    // An organiser sees their own guests even if they are in no tournament
    // (the rest of the ownership rules: guest-ownership.test.ts).
    const organiser = await createUser("org2", { organiser: true });
    const loose = await createPlayer("Not In Any Tournament", {
      owner_id: organiser.id,
    });
    const seen = await organiser.client
      .from("players")
      .select("id")
      .eq("id", loose);
    expect(seen.data).toEqual([{ id: loose }]);
    const shooter = await createUser("shooter");
    const notSeen = await shooter.client
      .from("players")
      .select("id")
      .eq("id", loose);
    expect(notSeen.data).toEqual([]);
  });

  it("never lets non-organisers read the private note", async () => {
    const organiser = await createUser("org", { organiser: true });
    const shooter = await createUser("shooter");
    const owner = await createUser("owner", { organiser: true });
    const s = await setupTournament(owner);
    const playerId = await createPlayer("Noted");
    await createEntry(s.tournamentId, s.menId, playerId);
    await advance(s.tournamentId, "open"); // player is now publicly visible

    const write = await organiser.client
      .from("player_private_notes")
      .insert({ player_id: playerId, note: "tall, left-handed" });
    expect(write.error).toBeNull();

    const read = await organiser.client
      .from("player_private_notes")
      .select("note")
      .eq("player_id", playerId);
    expect(read.data).toEqual([{ note: "tall, left-handed" }]);

    for (const reader of [shooter.client, anonClient()]) {
      const res = await reader
        .from("player_private_notes")
        .select("note")
        .eq("player_id", playerId);
      expect(res.data ?? []).toEqual([]);
    }
    const blockedWrite = await shooter.client
      .from("player_private_notes")
      .insert({ player_id: playerId, note: "x" });
    expect(blockedWrite.error).not.toBeNull();

    // The public players row does not expose the note in any column.
    const pub = await anonClient()
      .from("players")
      .select("*")
      .eq("id", playerId)
      .single();
    expect(JSON.stringify(pub.data)).not.toMatch(/left-handed/);
  });

  it("sets is_child when a player is added to a Kids category", async () => {
    const owner = await createUser("owner", { organiser: true });
    const s = await setupTournament(owner);
    const playerId = await createPlayer("Little One");
    await createEntry(s.tournamentId, s.kidsId, playerId);
    const { data } = await admin
      .from("players")
      .select("is_child")
      .eq("id", playerId)
      .single();
    expect(data?.is_child).toBe(true);
  });

  it("refuses to link a child to an account", async () => {
    const owner = await createUser("owner", { organiser: true });
    const adult = await createUser("adult");
    const s = await setupTournament(owner);
    const kid = await createPlayer("Kid");
    await createEntry(s.tournamentId, s.kidsId, kid);

    // Even the service role (and so any admin tooling) cannot link a child.
    const res = await admin
      .from("players")
      .update({ user_id: adult.id })
      .eq("id", kid);
    expect(failure(res)).toMatch(/players_child_no_account/);
    const direct = await admin
      .from("players")
      .insert({ display_name: "Kid 2", is_child: true, user_id: adult.id });
    expect(failure(direct)).toMatch(/players_child_no_account/);
  });

  it("refuses a Kids entry for a player linked to an account", async () => {
    const owner = await createUser("owner", { organiser: true });
    const adult = await createUser("adult");
    const s = await setupTournament(owner);
    const linked = await createPlayer("Adult", { user_id: adult.id });
    const res = await admin.from("entries").insert({
      tournament_id: s.tournamentId,
      category_id: s.kidsId,
      player_id: linked,
    });
    expect(failure(res)).toMatch(/linked to an account/);
    const { data } = await admin
      .from("players")
      .select("is_child")
      .eq("id", linked)
      .single();
    expect(data?.is_child).toBe(false);
  });

  it("lets only an admin clear is_child", async () => {
    const owner = await createUser("owner", { organiser: true });
    const boss = await createUser("boss", { admin: true });
    const s = await setupTournament(owner);
    const kid = await createPlayer("Kid", { owner_id: owner.id });
    await createEntry(s.tournamentId, s.kidsId, kid);

    const byOrganiser = await owner.client
      .from("players")
      .update({ is_child: false })
      .eq("id", kid);
    expect(byOrganiser.error).not.toBeNull();

    const byAdmin = await boss.client
      .from("players")
      .update({ is_child: false })
      .eq("id", kid)
      .select("is_child")
      .single();
    expect(byAdmin.data?.is_child).toBe(false);
  });

  it("does not delete a player who has entries", async () => {
    const owner = await createUser("owner", { organiser: true });
    const boss = await createUser("boss", { admin: true });
    const s = await setupTournament(owner);
    const used = await createPlayer("Used");
    await createEntry(s.tournamentId, s.menId, used);
    const free = await createPlayer("Free");

    const refused = await boss.client.from("players").delete().eq("id", used);
    expect(failure(refused)).toMatch(/foreign key|violates/i);
    const ok = await boss.client
      .from("players")
      .delete()
      .eq("id", free)
      .select("id");
    expect(ok.data).toEqual([{ id: free }]);

    // Organisers cannot delete players at all.
    const other = await createPlayer("Other");
    const denied = await owner.client
      .from("players")
      .delete()
      .eq("id", other)
      .select("id");
    expect(denied.data ?? []).toEqual([]);
  });

  it("lets a shooter edit their own player but not its protected fields", async () => {
    const me = await createUser("me");
    const mine = await me.client
      .from("players")
      .insert({ display_name: "Me", user_id: me.id })
      .select("id")
      .single();
    expect(mine.error).toBeNull();

    const rename = await me.client
      .from("players")
      .update({ display_name: "Me Renamed", country: "CZ" })
      .eq("id", mine.data!.id)
      .select("display_name")
      .single();
    expect(rename.data?.display_name).toBe("Me Renamed");

    const relink = await me.client
      .from("players")
      .update({ user_id: null })
      .eq("id", mine.data!.id);
    expect(relink.error).not.toBeNull();

    const someoneElse = await createUser("someone");
    const forged = await me.client
      .from("players")
      .insert({ display_name: "Forged", user_id: someoneElse.id });
    expect(forged.error).not.toBeNull();

    // Organisers cannot edit a player that belongs to an account.
    const organiser = await createUser("org", { organiser: true });
    const edit = await organiser.client
      .from("players")
      .update({ display_name: "Hijacked" })
      .eq("id", mine.data!.id)
      .select("id");
    expect(edit.data ?? []).toEqual([]);
  });
});
