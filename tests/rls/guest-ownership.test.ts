import { describe, expect, it } from "vitest";
import {
  admin,
  createEntry,
  createPlayer,
  createUser,
  failure,
  setupTournament,
} from "./helpers";

/** Guest ownership (issue #47): who sees, picks, edits, transfers and removes. */

const tag = () =>
  `q${crypto
    .randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 8)}x`;

async function createGuest(
  user: Awaited<ReturnType<typeof createUser>>,
  name: string,
  extra: Record<string, unknown> = {},
) {
  const { data, error } = await user.client
    .from("players")
    .insert({ display_name: name, ...extra })
    .select("id, owner_id")
    .single();
  expect(error).toBeNull();
  return data!;
}

async function canSee(
  user: Awaited<ReturnType<typeof createUser>>,
  id: string,
): Promise<boolean> {
  const { data } = await user.client.from("players").select("id").eq("id", id);
  return (data ?? []).length === 1;
}

// PostgREST returns at most 1000 rows a request: page (the local database may hold more players).
async function pickableIds(user: Awaited<ReturnType<typeof createUser>>) {
  const ids = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await user.client
      .rpc("pickable_players")
      .order("id")
      .range(from, from + 999);
    expect(error).toBeNull();
    for (const r of (data ?? []) as { id: string }[]) ids.add(r.id);
    if ((data ?? []).length < 1000) break;
  }
  return ids;
}

describe("guest ownership: creation", () => {
  it("makes the creating organiser or admin the owner, whatever the client sends", async () => {
    const a = await createUser("own-a", { organiser: true });
    const b = await createUser("own-b", { organiser: true });
    const boss = await createUser("own-boss", { admin: true });
    expect((await createGuest(a, "Mine")).owner_id).toBe(a.id);
    expect((await createGuest(a, "Forged", { owner_id: b.id })).owner_id).toBe(
      a.id,
    );
    expect((await createGuest(boss, "Boss guest")).owner_id).toBe(boss.id);
  });

  it("gives accounts and service-role imports no owner", async () => {
    const shooter = await createUser("own-shooter");
    const own = await shooter.client
      .from("players")
      .insert({ display_name: "Me", user_id: shooter.id, owner_id: shooter.id })
      .select("owner_id")
      .single();
    expect(own.error).toBeNull();
    expect(own.data?.owner_id).toBeNull();
    expect(
      (
        await admin
          .from("players")
          .insert({ display_name: "Imp" })
          .select("owner_id")
          .single()
      ).data?.owner_id,
    ).toBeNull();
  });

  it("refuses an owner on an account holder", async () => {
    const a = await createUser("own-a2", { organiser: true });
    const shooter = await createUser("own-sh2");
    const res = await admin
      .from("players")
      .insert({ display_name: "X", user_id: shooter.id, owner_id: a.id });
    expect(failure(res)).toMatch(/players_owner_guest_only/);
  });

  it("audits the creation with its owner", async () => {
    const a = await createUser("own-a3", { organiser: true });
    const g = await createGuest(a, "Audited");
    const { data } = await admin
      .from("audit_log")
      .select("action, actor, new_data")
      .eq("table_name", "players")
      .eq("row_id", g.id);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ action: "INSERT", actor: a.id });
    expect(data![0].new_data.owner_id).toBe(a.id);
  });
});

describe("guest ownership: seeing and picking", () => {
  it("hides another organiser's un-entered guest, from reads, search and the picker", async () => {
    const a = await createUser("vis-a", { organiser: true });
    const b = await createUser("vis-b", { organiser: true });
    const boss = await createUser("vis-boss", { admin: true });
    const t = tag();
    const g = await createGuest(a, `Private ${t}`);

    expect(await canSee(a, g.id)).toBe(true);
    expect(await canSee(boss, g.id)).toBe(true);
    expect(await canSee(b, g.id)).toBe(false);

    expect((await pickableIds(a)).has(g.id)).toBe(true);
    expect((await pickableIds(boss)).has(g.id)).toBe(true);
    expect((await pickableIds(b)).has(g.id)).toBe(false);

    const found = await b.client.rpc("search_players", { p_query: t });
    expect(found.data).toEqual([]);
    const foundA = await a.client.rpc("search_players", { p_query: t });
    expect((foundA.data as { id: string }[]).map((r) => r.id)).toEqual([g.id]);
  });

  it("shows a guest to the organiser of a tournament it is entered in", async () => {
    const a = await createUser("vis-a2", { organiser: true });
    const b = await createUser("vis-b2", { organiser: true });
    const g = await createGuest(a, "Shared");
    const sb = await setupTournament(b);
    expect(await canSee(b, g.id)).toBe(false);
    await createEntry(sb.tournamentId, sb.menId, g.id);
    expect(await canSee(b, g.id)).toBe(true);
    expect((await pickableIds(b)).has(g.id)).toBe(true);
    // Entered in a draft tournament of b: still hidden from a third organiser.
    const c = await createUser("vis-c2", { organiser: true });
    expect(await canSee(c, g.id)).toBe(false);
  });

  it("lets every organiser pick account players", async () => {
    const a = await createUser("vis-a3", { organiser: true });
    const shooter = await createUser("vis-sh3");
    await shooter.client
      .from("players")
      .insert({ display_name: "Account Holder", user_id: shooter.id });
    const { data } = await admin
      .from("players")
      .select("id")
      .eq("user_id", shooter.id)
      .single();
    expect(await canSee(a, data!.id)).toBe(true);
    expect((await pickableIds(a)).has(data!.id)).toBe(true);
  });

  it("never lets a plain user read or list un-entered guests", async () => {
    const a = await createUser("vis-a4", { organiser: true });
    const shooter = await createUser("vis-sh4");
    const g = await createGuest(a, "Hidden");
    expect(await canSee(shooter, g.id)).toBe(false);
    expect((await pickableIds(shooter)).has(g.id)).toBe(false);
  });

  it("keeps a child guest away from other organisers too", async () => {
    const a = await createUser("vis-a5", { organiser: true });
    const b = await createUser("vis-b5", { organiser: true });
    const sa = await setupTournament(a);
    const kid = await createGuest(a, "Kiddo");
    await createEntry(sa.tournamentId, sa.kidsId, kid.id);
    expect(await canSee(a, kid.id)).toBe(true);
    expect(await canSee(b, kid.id)).toBe(false);
    expect((await pickableIds(b)).has(kid.id)).toBe(false);
    const { data } = await admin
      .from("players")
      .select("is_child, user_id")
      .eq("id", kid.id)
      .single();
    expect(data).toMatchObject({ is_child: true, user_id: null });
  });

  it("refuses to enter a guest the organiser may not pick", async () => {
    const a = await createUser("pick-a", { organiser: true });
    const b = await createUser("pick-b", { organiser: true });
    const sb = await setupTournament(b);
    const g = await createGuest(a, "Not yours");
    const refused = await b.client.from("entries").insert({
      tournament_id: sb.tournamentId,
      category_id: sb.menId,
      player_id: g.id,
    });
    expect(refused.error).not.toBeNull();

    // The owner can, and then b can use the guest too (it is entered now).
    const sa = await setupTournament(a);
    const ok = await a.client.from("entries").insert({
      tournament_id: sa.tournamentId,
      category_id: sa.menId,
      player_id: g.id,
    });
    expect(ok.error).toBeNull();
    const sa2 = await setupTournament(a);
    await createEntry(sa2.tournamentId, sa2.menId, g.id);
  });

  it("lets an admin who organises a tournament pick anyone", async () => {
    const a = await createUser("pick-a2", { organiser: true });
    const boss = await createUser("pick-boss", { admin: true });
    const sb = await setupTournament(boss);
    const g = await createGuest(a, "Anyone");
    const ok = await boss.client.from("entries").insert({
      tournament_id: sb.tournamentId,
      category_id: sb.menId,
      player_id: g.id,
    });
    expect(ok.error).toBeNull();
  });
});

describe("guest ownership: admins (issue #51)", () => {
  it("lets an admin see every guest and enter one in another organiser's tournament", async () => {
    const a = await createUser("adm-a", { organiser: true });
    const b = await createUser("adm-b", { organiser: true });
    const boss = await createUser("adm-boss", { admin: true });
    const g = await createGuest(a, "Admin Visible");
    const sb = await setupTournament(b);
    expect(await canSee(boss, g.id)).toBe(true);

    const { data: listed } = await boss.client
      .from("players")
      .select("id")
      .is("user_id", null)
      .eq("owner_id", a.id);
    expect((listed ?? []).map((r) => r.id)).toContain(g.id);

    expect((await pickableIds(boss)).has(g.id)).toBe(true);

    const ok = await boss.client.from("entries").insert({
      tournament_id: sb.tournamentId,
      category_id: sb.menId,
      player_id: g.id,
    });
    expect(ok.error).toBeNull();
  });
});

describe("guest ownership: editing", () => {
  it("lets the owner and admins edit, not other organisers who see the guest", async () => {
    const a = await createUser("edit-a", { organiser: true });
    const b = await createUser("edit-b", { organiser: true });
    const boss = await createUser("edit-boss", { admin: true });
    const sb = await setupTournament(b);
    const g = await createGuest(a, "Original");
    await createEntry(sb.tournamentId, sb.menId, g.id);
    expect(await canSee(b, g.id)).toBe(true);

    const byB = await b.client
      .from("players")
      .update({ display_name: "Hijacked" })
      .eq("id", g.id)
      .select("id");
    expect(byB.data ?? []).toHaveLength(0);

    const byA = await a.client
      .from("players")
      .update({ display_name: "Renamed", country: "HU" })
      .eq("id", g.id)
      .select("display_name");
    expect(byA.data).toEqual([{ display_name: "Renamed" }]);

    const byBoss = await boss.client
      .from("players")
      .update({ country: "RO" })
      .eq("id", g.id)
      .select("country");
    expect(byBoss.data).toEqual([{ country: "RO" }]);
  });

  it("lets only an admin edit a guest with no owner", async () => {
    const a = await createUser("edit-a2", { organiser: true });
    const boss = await createUser("edit-boss2", { admin: true });
    const sa = await setupTournament(a);
    const g = await createPlayer("Imported");
    await createEntry(sa.tournamentId, sa.menId, g);
    expect(await canSee(a, g)).toBe(true);
    const byA = await a.client
      .from("players")
      .update({ display_name: "Nope" })
      .eq("id", g)
      .select("id");
    expect(byA.data ?? []).toHaveLength(0);
    const byBoss = await boss.client
      .from("players")
      .update({ display_name: "Fixed" })
      .eq("id", g)
      .select("id");
    expect(byBoss.data).toHaveLength(1);
  });

  it("refuses direct changes of the owner, even by the owner or an admin", async () => {
    const a = await createUser("edit-a3", { organiser: true });
    const b = await createUser("edit-b3", { organiser: true });
    const boss = await createUser("edit-boss3", { admin: true });
    const g = await createGuest(a, "Mine");
    for (const who of [a, boss]) {
      const res = await who.client
        .from("players")
        .update({ owner_id: b.id })
        .eq("id", g.id);
      expect(failure(res)).toMatch(/transfer_guest_owner/);
    }
    const { data } = await admin
      .from("players")
      .select("owner_id")
      .eq("id", g.id)
      .single();
    expect(data?.owner_id).toBe(a.id);
  });
});

describe("guest ownership: transfer", () => {
  it("lets only an admin transfer, and audits it", async () => {
    const a = await createUser("tr-a", { organiser: true });
    const b = await createUser("tr-b", { organiser: true });
    const boss = await createUser("tr-boss", { admin: true });
    const g = await createGuest(a, "Moving");

    for (const who of [a, b]) {
      const res = await who.client.rpc("transfer_guest_owner", {
        p_player: g.id,
        p_new_owner: b.id,
      });
      expect(failure(res)).toMatch(/admin_only/);
    }

    const ok = await boss.client.rpc("transfer_guest_owner", {
      p_player: g.id,
      p_new_owner: b.id,
    });
    expect(ok.error).toBeNull();
    // The previous owner loses edit rights (and sight, as nothing is entered).
    expect(await canSee(a, g.id)).toBe(false);
    const byB = await b.client
      .from("players")
      .update({ display_name: "Mine now" })
      .eq("id", g.id)
      .select("id");
    expect(byB.data).toHaveLength(1);

    const { data } = await admin
      .from("audit_log")
      .select("actor, old_data, new_data")
      .eq("table_name", "players")
      .eq("row_id", g.id)
      .eq("action", "UPDATE")
      .order("id", { ascending: true })
      .limit(1);
    expect(data![0].actor).toBe(boss.id);
    expect(data![0].old_data.owner_id).toBe(a.id);
    expect(data![0].new_data.owner_id).toBe(b.id);
  });

  it("assigns an owner to an ownerless guest, and keeps past entries", async () => {
    const a = await createUser("tr-a2", { organiser: true });
    const boss = await createUser("tr-boss2", { admin: true });
    const sa = await setupTournament(a);
    const g = await createPlayer("Old import");
    const entry = await createEntry(sa.tournamentId, sa.menId, g);
    const ok = await boss.client.rpc("transfer_guest_owner", {
      p_player: g,
      p_new_owner: a.id,
    });
    expect(ok.error).toBeNull();
    const { data } = await admin
      .from("entries")
      .select("player_id")
      .eq("id", entry)
      .single();
    expect(data?.player_id).toBe(g);
  });

  it("only transfers to organisers and admins, and never for accounts", async () => {
    const a = await createUser("tr-a3", { organiser: true });
    const boss = await createUser("tr-boss3", { admin: true });
    const shooter = await createUser("tr-sh3");
    const g = await createGuest(a, "Stay");
    const toShooter = await boss.client.rpc("transfer_guest_owner", {
      p_player: g.id,
      p_new_owner: shooter.id,
    });
    expect(failure(toShooter)).toMatch(/owner_not_organiser/);

    await shooter.client
      .from("players")
      .insert({ display_name: "Acct", user_id: shooter.id });
    const { data: acct } = await admin
      .from("players")
      .select("id")
      .eq("user_id", shooter.id)
      .single();
    const forAccount = await boss.client.rpc("transfer_guest_owner", {
      p_player: acct!.id,
      p_new_owner: a.id,
    });
    expect(failure(forAccount)).toMatch(/player_has_account/);
  });
});

describe("guest ownership: removing", () => {
  it("lets the owner remove a guest with no entries, not one with entries", async () => {
    const a = await createUser("rm-a", { organiser: true });
    const sa = await setupTournament(a);
    const free = await createGuest(a, "Free");
    const used = await createGuest(a, "Used");
    await createEntry(sa.tournamentId, sa.menId, used.id);

    const refused = await a.client.rpc("remove_guest", { p_player: used.id });
    expect(failure(refused)).toMatch(/guest_has_entries/);
    expect(await canSee(a, used.id)).toBe(true);

    const ok = await a.client.rpc("remove_guest", { p_player: free.id });
    expect(ok.error).toBeNull();
    const { data } = await admin.from("players").select("id").eq("id", free.id);
    expect(data).toEqual([]);

    const { data: log } = await admin
      .from("audit_log")
      .select("action, old_data")
      .eq("table_name", "players")
      .eq("row_id", free.id)
      .eq("action", "DELETE");
    expect(log).toHaveLength(1);
    expect(log![0].old_data.owner_id).toBe(a.id);
  });

  it("refuses everyone but the owner and admins", async () => {
    const a = await createUser("rm-a2", { organiser: true });
    const b = await createUser("rm-b2", { organiser: true });
    const boss = await createUser("rm-boss2", { admin: true });
    const shooter = await createUser("rm-sh2");
    const g = await createGuest(a, "Guarded");
    for (const who of [b, shooter]) {
      const res = await who.client.rpc("remove_guest", { p_player: g.id });
      expect(failure(res)).toMatch(/forbidden/);
    }
    // An ownerless guest: not even an organiser who sees it.
    const loose = await createPlayer("Ownerless");
    const res = await a.client.rpc("remove_guest", { p_player: loose });
    expect(failure(res)).toMatch(/forbidden/);

    expect(
      (await boss.client.rpc("remove_guest", { p_player: g.id })).error,
    ).toBeNull();
    expect(
      (await boss.client.rpc("remove_guest", { p_player: loose })).error,
    ).toBeNull();
  });

  it("does not let organisers delete players directly", async () => {
    const a = await createUser("rm-a3", { organiser: true });
    const g = await createGuest(a, "Direct");
    const res = await a.client
      .from("players")
      .delete()
      .eq("id", g.id)
      .select("id");
    expect(res.data ?? []).toHaveLength(0);
    expect(await canSee(a, g.id)).toBe(true);
  });
});

describe("guest ownership: merge, link and names", () => {
  it("drops the removed player's ownership and keeps the survivor's", async () => {
    const a = await createUser("mg-a", { organiser: true });
    const b = await createUser("mg-b", { organiser: true });
    const boss = await createUser("mg-boss", { admin: true });
    const source = await createGuest(a, "Dup");
    const target = await createGuest(b, "Keeper");
    const res = await boss.client.rpc("merge_players", {
      p_source: source.id,
      p_target: target.id,
    });
    expect(res.error).toBeNull();
    const { data: t } = await admin
      .from("players")
      .select("owner_id")
      .eq("id", target.id)
      .single();
    expect(t?.owner_id).toBe(b.id);
    const { data: s } = await admin
      .from("players")
      .select("id")
      .eq("id", source.id);
    expect(s).toEqual([]);
    const { data: log } = await admin
      .from("audit_log")
      .select("old_data")
      .eq("table_name", "players")
      .eq("row_id", source.id)
      .eq("action", "DELETE");
    expect(log![0].old_data.owner_id).toBe(a.id);
  });

  it("clears the owner when a guest is linked to an account", async () => {
    const a = await createUser("ln-a", { organiser: true });
    const boss = await createUser("ln-boss", { admin: true });
    const shooter = await createUser("ln-sh");
    const g = await createGuest(a, "Claimed");
    const res = await boss.client.rpc("admin_link_player", {
      p_player: g.id,
      p_user: shooter.id,
    });
    expect(res.error).toBeNull();
    const { data } = await admin
      .from("players")
      .select("owner_id, user_id")
      .eq("id", g.id)
      .single();
    expect(data).toEqual({ owner_id: null, user_id: shooter.id });
  });

  it("shows owner names to organisers and admins only, and only for staff", async () => {
    const a = await createUser("nm-a", { organiser: true });
    const shooter = await createUser("nm-sh");
    await admin
      .from("profiles")
      .update({ display_name: "Owner A" })
      .eq("id", a.id);
    await admin
      .from("profiles")
      .update({ display_name: "Shooter" })
      .eq("id", shooter.id);
    const b = await createUser("nm-b", { organiser: true });
    const res = await b.client.rpc("guest_owner_names", {
      p_ids: [a.id, shooter.id],
    });
    expect(res.data).toEqual([{ id: a.id, display_name: "Owner A" }]);
    const denied = await shooter.client.rpc("guest_owner_names", {
      p_ids: [a.id],
    });
    expect(failure(denied)).toMatch(/forbidden/);
  });

  it("filters the admin search by guests and by no owner", async () => {
    const a = await createUser("fl-a", { organiser: true });
    const boss = await createUser("fl-boss", { admin: true });
    const t = tag();
    const owned = await createGuest(a, `Owned ${t}`);
    const loose = await createPlayer(`Loose ${t}`);
    const ids = async (filter: string) =>
      (
        ((
          await boss.client.rpc("search_players", {
            p_query: t,
            p_filter: filter,
          })
        ).data ?? []) as { id: string }[]
      )
        .map((r) => r.id)
        .sort();
    expect(await ids("")).toEqual([owned.id, loose].sort());
    expect(await ids("guests")).toEqual([owned.id, loose].sort());
    expect(await ids("noowner")).toEqual([loose]);
  });
});
