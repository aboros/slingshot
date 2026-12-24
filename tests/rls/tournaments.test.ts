import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createUser,
  failure,
  scenario,
  setupTournament,
  shot,
} from "./helpers";

async function statusOf(id: string) {
  const { data } = await admin
    .from("tournaments")
    .select("status")
    .eq("id", id)
    .single();
  return data?.status;
}

describe("tournament visibility", () => {
  it("hides Draft tournaments from spectators, shooters and other organisers", async () => {
    const owner = await createUser("owner", { organiser: true });
    const other = await createUser("other", { organiser: true });
    const shooter = await createUser("shooter");
    const boss = await createUser("boss", { admin: true });
    const s = await setupTournament(owner);

    for (const reader of [anonClient(), shooter.client, other.client]) {
      const t = await reader
        .from("tournaments")
        .select("id")
        .eq("id", s.tournamentId);
      expect(t.data ?? []).toEqual([]);
      const c = await reader
        .from("categories")
        .select("id")
        .eq("tournament_id", s.tournamentId);
      expect(c.data ?? []).toEqual([]);
      const r = await reader
        .from("rounds")
        .select("category_id")
        .eq("category_id", s.menId);
      expect(r.data ?? []).toEqual([]);
      const p = await reader
        .from("category_points")
        .select("category_id")
        .eq("category_id", s.menId);
      expect(p.data ?? []).toEqual([]);
    }
    for (const reader of [owner.client, boss.client]) {
      const t = await reader
        .from("tournaments")
        .select("id")
        .eq("id", s.tournamentId);
      expect(t.data).toHaveLength(1);
    }

    await advance(s.tournamentId, "open");
    const pub = await anonClient()
      .from("tournaments")
      .select("id")
      .eq("id", s.tournamentId);
    expect(pub.data).toHaveLength(1);
    const rounds = await anonClient()
      .from("rounds")
      .select("category_id")
      .eq("category_id", s.menId);
    expect(rounds.data).toHaveLength(2);
  });
});

describe("tournament creation", () => {
  it("lets organisers create Draft tournaments only for themselves", async () => {
    const organiser = await createUser("org", { organiser: true });
    const shooter = await createUser("shooter");
    const row = { name: "Cup", event_date: "2026-12-01" };

    const ok = await organiser.client
      .from("tournaments")
      .insert({ ...row, owner_id: organiser.id })
      .select("status")
      .single();
    expect(ok.data?.status).toBe("draft");

    const notDraft = await organiser.client
      .from("tournaments")
      .insert({ ...row, owner_id: organiser.id, status: "open" });
    expect(notDraft.error).not.toBeNull();
    const forOther = await organiser.client
      .from("tournaments")
      .insert({ ...row, owner_id: shooter.id });
    expect(forOther.error).not.toBeNull();
    const byShooter = await shooter.client
      .from("tournaments")
      .insert({ ...row, owner_id: shooter.id });
    expect(byShooter.error).not.toBeNull();
  });

  it("only deletes Draft tournaments", async () => {
    const s0 = await scenario("open");
    const refused = await s0.owner.client
      .from("tournaments")
      .delete()
      .eq("id", s0.tournamentId);
    expect(refused.error).not.toBeNull();
    const draft = await setupTournament(s0.owner);
    const ok = await s0.owner.client
      .from("tournaments")
      .delete()
      .eq("id", draft.tournamentId)
      .select("id");
    expect(ok.data).toHaveLength(1);
  });
});

describe("tournament lifecycle", () => {
  it("follows Draft > Open (admin) > Live (organiser) > Finished", async () => {
    const owner = await createUser("owner", { organiser: true });
    const boss = await createUser("boss", { admin: true });
    const s = await setupTournament(owner);
    const set = (c: typeof owner.client, status: string) =>
      c.from("tournaments").update({ status }).eq("id", s.tournamentId);

    // The organiser cannot approve their own tournament.
    expect(failure(await set(owner.client, "open"))).toMatch(
      /Only an admin can approve/,
    );
    expect((await set(boss.client, "open")).error).toBeNull();
    // Nothing skips a state.
    expect(failure(await set(boss.client, "finished"))).toMatch(
      /Invalid status change/,
    );
    expect((await set(owner.client, "live")).error).toBeNull();
    expect((await set(owner.client, "finished")).error).toBeNull();
    // Reopening is admin only.
    expect(failure(await set(owner.client, "live"))).toMatch(
      /Only an admin can reopen/,
    );
    expect((await set(boss.client, "live")).error).toBeNull();
    expect(await statusOf(s.tournamentId)).toBe("live");
  });

  it("does not let other people change a status", async () => {
    const s = await scenario("open");
    const other = await createUser("other", { organiser: true });
    for (const user of [other, s.scorer, s.outsider]) {
      await user.client
        .from("tournaments")
        .update({ status: "live" })
        .eq("id", s.tournamentId);
    }
    expect(await statusOf(s.tournamentId)).toBe("open");
  });

  it("lets an admin undo Start only while nothing is recorded", async () => {
    const s = await scenario("live");
    const boss = await createUser("boss", { admin: true });
    const back = (c: typeof boss.client) =>
      c.from("tournaments").update({ status: "open" }).eq("id", s.tournamentId);

    expect(failure(await back(s.owner.client))).toMatch(
      /Only an admin can undo Start/,
    );

    const first = await s.scorer.client.from("shots").insert(shot(s, 1));
    expect(first.error).toBeNull();
    expect(failure(await back(boss.client))).toMatch(
      /once shots have been recorded/,
    );

    // Even a voided shot counts as recorded.
    await s.owner.client
      .from("shots")
      .update({ voided_at: new Date().toISOString() })
      .eq("entry_id", s.entryId);
    expect(failure(await back(boss.client))).toMatch(
      /once shots have been recorded/,
    );

    const clean = await scenario("live");
    const ok = await boss.client
      .from("tournaments")
      .update({ status: "open" })
      .eq("id", clean.tournamentId);
    expect(ok.error).toBeNull();
    expect(await statusOf(clean.tournamentId)).toBe("open");
  });

  it("does not let a non-admin change the owner", async () => {
    const s = await scenario("open");
    const other = await createUser("other", { organiser: true });
    const res = await s.owner.client
      .from("tournaments")
      .update({ owner_id: other.id })
      .eq("id", s.tournamentId);
    expect(res.error).not.toBeNull();
  });
});

describe("rules (categories, rounds, points)", () => {
  it("is editable in Draft and Open, locked from Live except for admins, and logged", async () => {
    const s = await scenario("open");
    const boss = await createUser("boss", { admin: true });
    const edit = (c: typeof boss.client, multiplier: number) =>
      c
        .from("rounds")
        .update({ multiplier })
        .eq("category_id", s.menId)
        .eq("round_number", 1)
        .select("multiplier");

    expect((await edit(s.owner.client, 3)).data).toEqual([{ multiplier: 3 }]);
    await advance(s.tournamentId, "live");

    expect(failure(await edit(s.owner.client, 2))).toMatch(/Rules are locked/);
    const points = await s.owner.client
      .from("category_points")
      .update({ points: 99 })
      .eq("category_id", s.menId)
      .eq("target_type", 3);
    expect(failure(points)).toMatch(/Rules are locked/);
    const newCat = await s.owner.client
      .from("categories")
      .insert({ tournament_id: s.tournamentId, name: "Late" });
    expect(failure(newCat)).toMatch(/Rules are locked/);

    expect((await edit(boss.client, 2)).data).toEqual([{ multiplier: 2 }]);
    const { data: log } = await admin
      .from("audit_log")
      .select("actor, action")
      .eq("tournament_id", s.tournamentId)
      .eq("table_name", "rounds")
      .eq("action", "UPDATE");
    expect(log?.some((l) => l.actor === boss.id)).toBe(true);
  });

  it("allows other organisers and shooters no rule edits at all", async () => {
    const s = await scenario("draft");
    const other = await createUser("other", { organiser: true });
    for (const user of [other, s.outsider]) {
      const res = await user.client
        .from("rounds")
        .update({ multiplier: 3 })
        .eq("category_id", s.menId)
        .select("multiplier");
      expect(res.data ?? []).toEqual([]);
    }
  });

  it("allows the WSA flag only in generic Men and Women categories", async () => {
    const s = await scenario("draft");
    const flag = (category: string) =>
      admin
        .from("rounds")
        .update({ is_wsa: true })
        .eq("category_id", category)
        .eq("round_number", 1);
    expect((await flag(s.menId)).error).toBeNull();
    expect(failure(await flag(s.kidsId))).toMatch(
      /only available in Men and Women/,
    );
    expect(failure(await flag(s.customId))).toMatch(
      /only available in Men and Women/,
    );
  });

  it("uses a generic category at most once and a name only for custom ones", async () => {
    const s = await scenario("draft");
    const dup = await admin
      .from("categories")
      .insert({ tournament_id: s.tournamentId, kind: "men" });
    expect(failure(dup)).toMatch(/categories_generic_once/);
    const both = await admin
      .from("categories")
      .insert({ tournament_id: s.tournamentId, kind: "women", name: "Women" });
    expect(failure(both)).toMatch(/categories_kind_xor_name/);
    const neither = await admin
      .from("categories")
      .insert({ tournament_id: s.tournamentId });
    expect(failure(neither)).toMatch(/categories_kind_xor_name/);
    // Custom names are unlimited duplicates of each other.
    const custom = await admin.from("categories").insert([
      { tournament_id: s.tournamentId, name: "A" },
      { tournament_id: s.tournamentId, name: "A" },
    ]);
    expect(custom.error).toBeNull();
  });

  it("validates target lines, multipliers and the sanity caps", async () => {
    const s = await scenario("draft");
    const round = (extra: Record<string, unknown>) =>
      admin.from("rounds").insert({
        category_id: s.customId,
        round_number: 9,
        target_line: [5],
        ...extra,
      });
    expect(failure(await round({ target_line: [9] }))).toMatch(
      /rounds_target_line_valid/,
    );
    expect(failure(await round({ target_line: [] }))).toMatch(
      /rounds_target_line_valid/,
    );
    expect(failure(await round({ target_line: Array(101).fill(5) }))).toMatch(
      /rounds_target_line_valid/,
    );
    expect(failure(await round({ multiplier: 4 }))).toMatch(
      /rounds_multiplier_range/,
    );
    expect((await round({ target_line: [101, 106, 3] })).error).toBeNull();

    // At most 20 categories per tournament.
    const many = Array.from({ length: 20 }, (_, i) => ({
      tournament_id: s.tournamentId,
      name: `C${i}`,
    }));
    expect(failure(await admin.from("categories").insert(many))).toMatch(
      /at most 20 categories/,
    );
  });

  it("does not orphan recorded shots", async () => {
    const s = await scenario("live");
    await s.scorer.client.from("shots").insert(shot(s, 3));
    const del = await admin
      .from("rounds")
      .delete()
      .eq("category_id", s.menId)
      .eq("round_number", 1);
    expect(failure(del)).toMatch(/recorded shots/);
    const shorten = await admin
      .from("rounds")
      .update({ target_line: [8, 7] })
      .eq("category_id", s.menId)
      .eq("round_number", 1);
    expect(failure(shorten)).toMatch(/orphans recorded shots/);
    const grow = await admin
      .from("rounds")
      .update({ target_line: [8, 7, 6, 5] })
      .eq("category_id", s.menId)
      .eq("round_number", 1);
    expect(grow.error).toBeNull();
  });
});

describe("scorer assignment", () => {
  it("is managed by the organiser and admin, visible to the scorer", async () => {
    const s = await scenario("open");
    const other = await createUser("other", { organiser: true });
    const newScorer = await createUser("newscorer");

    const byOutsider = await s.outsider.client
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: s.outsider.id });
    expect(byOutsider.error).not.toBeNull();
    const byOther = await other.client
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: newScorer.id });
    expect(byOther.error).not.toBeNull();

    const ok = await s.owner.client
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: newScorer.id });
    expect(ok.error).toBeNull();

    const own = await newScorer.client
      .from("tournament_scorers")
      .select("user_id")
      .eq("tournament_id", s.tournamentId);
    expect(own.data).toEqual([{ user_id: newScorer.id }]);
    const nosy = await s.outsider.client
      .from("tournament_scorers")
      .select("user_id")
      .eq("tournament_id", s.tournamentId);
    expect(nosy.data ?? []).toEqual([]);

    const removed = await s.owner.client
      .from("tournament_scorers")
      .delete()
      .eq("tournament_id", s.tournamentId)
      .eq("user_id", newScorer.id)
      .select("user_id");
    expect(removed.data).toHaveLength(1);
  });

  it("lets the owner and an admin assign anyone, including themselves", async () => {
    const s = await scenario("open");
    const boss = await createUser("boss", { admin: true });
    const assign = (c: typeof boss.client, user_id: string) =>
      c
        .from("tournament_scorers")
        .insert({ tournament_id: s.tournamentId, user_id });

    expect((await assign(s.owner.client, s.owner.id)).error).toBeNull();
    expect((await assign(boss.client, boss.id)).error).toBeNull();
    expect((await assign(boss.client, s.outsider.id)).error).toBeNull();
  });
});

describe("audit log", () => {
  it("is readable by the organiser and admin only, and not writable", async () => {
    const s = await scenario("live");
    const boss = await createUser("boss", { admin: true });
    const other = await createUser("other", { organiser: true });
    await s.scorer.client.from("shots").insert(shot(s, 1));

    const q = (c: typeof boss.client) =>
      c
        .from("audit_log")
        .select("actor, table_name, action")
        .eq("tournament_id", s.tournamentId)
        .eq("table_name", "shots");
    const owner = await q(s.owner.client);
    expect(owner.data).toEqual([
      { actor: s.scorer.id, table_name: "shots", action: "INSERT" },
    ]);
    expect((await q(boss.client)).data).toHaveLength(1);
    for (const c of [
      other.client,
      s.scorer.client,
      s.outsider.client,
      anonClient(),
    ]) {
      expect((await q(c)).data ?? []).toEqual([]);
    }

    const forge = await s.owner.client
      .from("audit_log")
      .insert({ table_name: "shots", action: "INSERT" });
    expect(forge.error).not.toBeNull();
    const wipe = await boss.client
      .from("audit_log")
      .delete()
      .eq("tournament_id", s.tournamentId);
    expect(wipe.error).not.toBeNull();
  });
});
