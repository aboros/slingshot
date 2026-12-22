import { describe, expect, it } from "vitest";
import {
  admin,
  anonClient,
  createEntry,
  createPlayer,
  createUser,
  failure,
  scenario,
} from "./helpers";

describe("entries: locked once Live", () => {
  it("refuses new and removed entries for everybody once Live, admins and the system included", async () => {
    const s = await scenario("live");
    const boss = await createUser("boss", { admin: true });
    const player = await createPlayer("Late");
    const row = {
      tournament_id: s.tournamentId,
      category_id: s.menId,
      player_id: player,
    };

    for (const [who, client] of [
      ["owner", s.owner.client],
      ["admin", boss.client],
      ["scorer", s.scorer.client],
      ["system", admin],
    ] as const) {
      const res = await client.from("entries").insert(row);
      expect(failure(res), who).toMatch(/entries_locked/);
    }

    for (const client of [s.owner.client, boss.client, admin]) {
      const del = await client.from("entries").delete().eq("id", s.entryId);
      expect(failure(del)).toMatch(/entries_locked/);
    }
  });

  it("keeps entries locked after Finished and after an admin reopens", async () => {
    const s = await scenario("finished");
    const player = await createPlayer("Late");
    const row = {
      tournament_id: s.tournamentId,
      category_id: s.menId,
      player_id: player,
    };
    expect(failure(await admin.from("entries").insert(row))).toMatch(
      /entries_locked/,
    );

    await admin
      .from("tournaments")
      .update({ status: "live" })
      .eq("id", s.tournamentId);
    expect(failure(await admin.from("entries").insert(row))).toMatch(
      /entries_locked/,
    );
  });

  it("allows organisers to add and remove entries in Draft and Open", async () => {
    for (const to of ["draft", "open"] as const) {
      const s = await scenario(to);
      const player = await createPlayer("Added", { owner_id: s.owner.id });
      const add = await s.owner.client
        .from("entries")
        .insert({
          tournament_id: s.tournamentId,
          category_id: s.customId,
          player_id: player,
        })
        .select("id")
        .single();
      expect(add.error, to).toBeNull();
      const del = await s.owner.client
        .from("entries")
        .delete()
        .eq("id", add.data!.id)
        .select("id");
      expect(del.data, to).toHaveLength(1);
    }
  });

  it("does not let other organisers, scorers or shooters add entries", async () => {
    const s = await scenario("open");
    const other = await createUser("other", { organiser: true });
    const player = await createPlayer("X");
    const row = {
      tournament_id: s.tournamentId,
      category_id: s.menId,
      player_id: player,
    };
    for (const user of [other, s.scorer, s.outsider]) {
      expect(
        (await user.client.from("entries").insert(row)).error,
      ).not.toBeNull();
    }
  });
});

describe("entries: constraints", () => {
  it("allows one entry per player and category, several categories per player", async () => {
    const s = await scenario("draft");
    const player = await createPlayer("Two Cats");
    await createEntry(s.tournamentId, s.menId, player);
    const dup = await admin.from("entries").insert({
      tournament_id: s.tournamentId,
      category_id: s.menId,
      player_id: player,
    });
    expect(failure(dup)).toMatch(/entries_player_category_key/);
    const second = await admin.from("entries").insert({
      tournament_id: s.tournamentId,
      category_id: s.customId,
      player_id: player,
    });
    expect(second.error).toBeNull();
  });

  it("keeps the denormalised tournament id consistent with the category", async () => {
    const a = await scenario("draft");
    const b = await scenario("draft");
    const player = await createPlayer("Mismatch");
    const res = await admin.from("entries").insert({
      tournament_id: a.tournamentId,
      category_id: b.menId,
      player_id: player,
    });
    expect(failure(res)).toMatch(/entries_category_fkey/);
  });

  it("is immutable except for re-pointing to another player (merge/claim)", async () => {
    const s = await scenario("open");
    const other = await createPlayer("Other");
    const retarget = await admin
      .from("entries")
      .update({ category_id: s.customId })
      .eq("id", s.entryId);
    expect(failure(retarget)).toMatch(/cannot be modified/);
    const repoint = await admin
      .from("entries")
      .update({ player_id: other })
      .eq("id", s.entryId);
    expect(repoint.error).toBeNull();
  });

  it("caps a tournament at 2000 entries", async () => {
    const s = await scenario("draft");
    const players = Array.from({ length: 2000 }, (_, i) => ({
      display_name: `P${i}`,
    }));
    const created = await admin.from("players").insert(players).select("id");
    const rows = created.data!.map((p) => ({
      tournament_id: s.tournamentId,
      category_id: s.customId,
      player_id: p.id,
    }));
    // 1 entry exists from the scenario; fill to the cap, then one more fails.
    const fill = await admin.from("entries").insert(rows.slice(0, 1999));
    expect(fill.error).toBeNull();
    const over = await admin.from("entries").insert(rows[1999]);
    expect(failure(over)).toMatch(/at most 2000 entries/);
  }, 120000);
});

describe("entries: self sign-up", () => {
  async function shooterWithPlayer() {
    const user = await createUser("shooter");
    const playerId = await createPlayer("Shooter", { user_id: user.id });
    return { user, playerId };
  }

  it("lets a shooter sign up to an Open tournament and withdraw until Live", async () => {
    const s = await scenario("open");
    const { user, playerId } = await shooterWithPlayer();
    const row = {
      tournament_id: s.tournamentId,
      category_id: s.menId,
      player_id: playerId,
    };

    const ok = await user.client
      .from("entries")
      .insert(row)
      .select("id")
      .single();
    expect(ok.error).toBeNull();
    // A custom category and a second category are fine too.
    const custom = await user.client
      .from("entries")
      .insert({ ...row, category_id: s.customId });
    expect(custom.error).toBeNull();

    const withdraw = await user.client
      .from("entries")
      .delete()
      .eq("id", ok.data!.id)
      .select("id");
    expect(withdraw.data).toHaveLength(1);

    await admin
      .from("tournaments")
      .update({ status: "live" })
      .eq("id", s.tournamentId);
    const stuck = await user.client
      .from("entries")
      .delete()
      .eq("player_id", playerId);
    expect(failure(stuck)).toMatch(/entries_locked/);
    const late = await user.client.from("entries").insert(row);
    expect(late.error).not.toBeNull();
  });

  it("refuses self sign-up to Kids, to Draft tournaments, and for other people's players", async () => {
    const draft = await scenario("draft");
    const open = await scenario("open");
    const { user, playerId } = await shooterWithPlayer();
    const mk = (s: typeof open, category: string, player = playerId) => ({
      tournament_id: s.tournamentId,
      category_id: category,
      player_id: player,
    });

    expect(
      (await user.client.from("entries").insert(mk(open, open.kidsId))).error,
    ).not.toBeNull();
    expect(
      (await user.client.from("entries").insert(mk(draft, draft.menId))).error,
    ).not.toBeNull();

    const guest = await createPlayer("Not mine");
    expect(
      (await user.client.from("entries").insert(mk(open, open.menId, guest)))
        .error,
    ).not.toBeNull();
    const kid = await createPlayer("Kid", { is_child: true });
    expect(
      (await user.client.from("entries").insert(mk(open, open.menId, kid)))
        .error,
    ).not.toBeNull();
  });

  it("lets anyone read entries of public tournaments, nobody read Draft ones", async () => {
    const s = await scenario("draft");
    const anon = anonClient();
    expect(
      (
        await anon
          .from("entries")
          .select("id")
          .eq("tournament_id", s.tournamentId)
      ).data ?? [],
    ).toEqual([]);
    expect(
      (
        await s.outsider.client
          .from("entries")
          .select("id")
          .eq("tournament_id", s.tournamentId)
      ).data ?? [],
    ).toEqual([]);
    await admin
      .from("tournaments")
      .update({ status: "open" })
      .eq("id", s.tournamentId);
    expect(
      (
        await anon
          .from("entries")
          .select("id")
          .eq("tournament_id", s.tournamentId)
      ).data,
    ).toHaveLength(1);
  });
});
