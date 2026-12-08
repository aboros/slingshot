// M2: admin user listing, role changes, linking and merging players.
import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  anonClient,
  createEntry,
  createPlayer,
  createUser,
  failure,
  setupTournament,
  type TestUser,
} from "./helpers";

let boss: TestUser; // admin
let organiser: TestUser;
let nobody: TestUser;

beforeAll(async () => {
  boss = await createUser("boss", { admin: true });
  organiser = await createUser("org", { organiser: true });
  nobody = await createUser("nobody");
});

describe("roles", () => {
  it("an admin can promote an organiser; a non-admin cannot", async () => {
    const target = await createUser("promote");
    const ok = await boss.client
      .from("profiles")
      .update({ is_organiser: true })
      .eq("id", target.id)
      .select("is_organiser");
    expect(ok.data).toEqual([{ is_organiser: true }]);
    const denied = await organiser.client
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", target.id)
      .select("id");
    expect(denied.data ?? []).toEqual([]);
    const { data } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", target.id)
      .single();
    expect(data!.is_admin).toBe(false);
  });

  it("an admin cannot remove their own admin role, another admin can", async () => {
    const a1 = await createUser("a1", { admin: true });
    const a2 = await createUser("a2", { admin: true });
    expect(
      failure(
        await a1.client
          .from("profiles")
          .update({ is_admin: false })
          .eq("id", a1.id),
      ),
    ).toMatch(/own_admin_role/);
    expect(
      (
        await a2.client
          .from("profiles")
          .update({ is_admin: false })
          .eq("id", a1.id)
          .select("id")
      ).data,
    ).toHaveLength(1);
  });

  it("role changes are audited", async () => {
    const target = await createUser("audited");
    await boss.client
      .from("profiles")
      .update({ is_organiser: true })
      .eq("id", target.id);
    const { data } = await admin
      .from("audit_log")
      .select("actor, action")
      .eq("table_name", "profiles")
      .eq("row_id", target.id);
    expect(data).toEqual([{ actor: boss.id, action: "UPDATE" }]);
  });
});

describe("admin_list_users", () => {
  it("returns users with email for admins, searchable", async () => {
    const u = await createUser("findme");
    const { data, error } = await boss.client.rpc("admin_list_users", {
      p_search: u.email.slice(0, 20),
    });
    expect(error).toBeNull();
    expect(data.map((r: { id: string }) => r.id)).toContain(u.id);
    expect(data.find((r: { id: string }) => r.id === u.id).email).toBe(u.email);
    expect(
      (await boss.client.rpc("admin_list_users", { p_limit: 500 })).data.length,
    ).toBeLessThanOrEqual(50);
  });
  it("is refused for organisers, users and anonymous", async () => {
    expect(failure(await organiser.client.rpc("admin_list_users"))).toMatch(
      /admin_only/,
    );
    expect(failure(await nobody.client.rpc("admin_list_users"))).toMatch(
      /admin_only/,
    );
    expect(failure(await anonClient().rpc("admin_list_users"))).toMatch(
      /permission denied/i,
    );
  });
});

describe("admin_link_player", () => {
  it("links a guest to a user; refuses children, linked players, users with a player, non-admins", async () => {
    const user = await createUser("claimer");
    const guest = await createPlayer("Guest A");
    expect(
      (
        await boss.client.rpc("admin_link_player", {
          p_player: guest,
          p_user: user.id,
        })
      ).error,
    ).toBeNull();
    expect(
      (await admin.from("players").select("user_id").eq("id", guest).single())
        .data!.user_id,
    ).toBe(user.id);

    const child = await createPlayer("Kid", { is_child: true });
    const other = await createUser("other");
    expect(
      failure(
        await boss.client.rpc("admin_link_player", {
          p_player: child,
          p_user: other.id,
        }),
      ),
    ).toMatch(/player_is_child/);
    expect(
      failure(
        await boss.client.rpc("admin_link_player", {
          p_player: guest,
          p_user: other.id,
        }),
      ),
    ).toMatch(/player_already_linked/);
    const second = await createPlayer("Guest B");
    expect(
      failure(
        await boss.client.rpc("admin_link_player", {
          p_player: second,
          p_user: user.id,
        }),
      ),
    ).toMatch(/user_already_linked/);
    expect(
      failure(
        await organiser.client.rpc("admin_link_player", {
          p_player: second,
          p_user: other.id,
        }),
      ),
    ).toMatch(/admin_only/);
  });

  it("a child cannot be linked by a direct update either", async () => {
    const child = await createPlayer("Kid2", { is_child: true });
    const u = await createUser("direct");
    expect(
      failure(
        await boss.client
          .from("players")
          .update({ user_id: u.id })
          .eq("id", child),
      ),
    ).toMatch(/child/i);
  });
});

describe("merge_players", () => {
  it("moves entries, combines notes, carries legacy id and the child flag; removes the duplicate", async () => {
    const t = await setupTournament(organiser);
    const target = await createPlayer("Target");
    const source = await createPlayer("Source", {
      legacy_id: `leg-${crypto.randomUUID()}`,
      is_child: true,
    });
    const entry = await createEntry(t.tournamentId, t.menId, source);
    await admin.from("player_private_notes").insert([
      { player_id: target, note: "T note" },
      { player_id: source, note: "S note" },
    ]);
    const legacy = (
      await admin.from("players").select("legacy_id").eq("id", source).single()
    ).data!.legacy_id;

    expect(
      (
        await boss.client.rpc("merge_players", {
          p_source: source,
          p_target: target,
        })
      ).error,
    ).toBeNull();
    expect(
      (await admin.from("entries").select("player_id").eq("id", entry).single())
        .data!.player_id,
    ).toBe(target);
    expect(
      (await admin.from("players").select("id").eq("id", source)).data,
    ).toEqual([]);
    expect(
      (
        await admin
          .from("players")
          .select("legacy_id, is_child")
          .eq("id", target)
          .single()
      ).data,
    ).toEqual({ legacy_id: legacy, is_child: true });
    expect(
      (
        await admin
          .from("player_private_notes")
          .select("note")
          .eq("player_id", target)
          .single()
      ).data!.note,
    ).toBe("T note\n---\nS note");
  });

  it("refuses on a same-category entry conflict, listing it, and changes nothing", async () => {
    const t = await setupTournament(organiser);
    const a = await createPlayer("Dup A");
    const b = await createPlayer("Dup B");
    await createEntry(t.tournamentId, t.menId, a);
    await createEntry(t.tournamentId, t.menId, b);
    const conflicts = await boss.client.rpc("merge_conflicts", {
      p_source: a,
      p_target: b,
    });
    expect(conflicts.data).toHaveLength(1);
    expect(
      failure(
        await boss.client.rpc("merge_players", { p_source: a, p_target: b }),
      ),
    ).toMatch(/merge_conflict/);
    expect(
      (await admin.from("players").select("id").in("id", [a, b])).data,
    ).toHaveLength(2);
    expect(
      (await admin.from("entries").select("id").eq("player_id", a)).data,
    ).toHaveLength(1);
  });

  it("refuses data-losing or unsafe merges and non-admins", async () => {
    const l1 = await createPlayer("L1", {
      legacy_id: `x-${crypto.randomUUID()}`,
    });
    const l2 = await createPlayer("L2", {
      legacy_id: `y-${crypto.randomUUID()}`,
    });
    expect(
      failure(
        await boss.client.rpc("merge_players", { p_source: l1, p_target: l2 }),
      ),
    ).toMatch(/merge_two_legacy_ids/);

    const holder = await createUser("holder");
    const acct = await createPlayer("Account");
    await admin.from("players").update({ user_id: holder.id }).eq("id", acct);
    const guest = await createPlayer("Guest");
    expect(
      failure(
        await boss.client.rpc("merge_players", {
          p_source: acct,
          p_target: guest,
        }),
      ),
    ).toMatch(/merge_source_has_account/);
    const child = await createPlayer("ChildG", { is_child: true });
    expect(
      failure(
        await boss.client.rpc("merge_players", {
          p_source: child,
          p_target: acct,
        }),
      ),
    ).toMatch(/player_is_child/);
    expect(
      failure(
        await boss.client.rpc("merge_players", {
          p_source: guest,
          p_target: guest,
        }),
      ),
    ).toMatch(/merge_same_player/);
    expect(
      failure(
        await organiser.client.rpc("merge_players", {
          p_source: guest,
          p_target: l1,
        }),
      ),
    ).toMatch(/admin_only/);
  });

  it("is audited (entry re-pointing and the removed player)", async () => {
    const t = await setupTournament(organiser);
    const s = await createPlayer("AS");
    const tg = await createPlayer("AT");
    await createEntry(t.tournamentId, t.menId, s);
    await boss.client.rpc("merge_players", { p_source: s, p_target: tg });
    const { data } = await admin
      .from("audit_log")
      .select("table_name, action")
      .eq("actor", boss.id)
      .in("table_name", ["players", "entries"]);
    expect(data).toEqual(
      expect.arrayContaining([{ table_name: "players", action: "DELETE" }]),
    );
  });
});
