import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  createEntry,
  failure,
  scenario,
  shot,
} from "./helpers";

describe("correct_shot", () => {
  it("voids the shot and records the replacement in one go (organiser)", async () => {
    const s = await scenario();
    const ins = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, true))
      .select("id")
      .single();
    expect(ins.error).toBeNull();
    const r = await s.owner.client.rpc("correct_shot", {
      p_shot: ins.data!.id,
      p_hit: false,
    });
    expect(r.error).toBeNull();
    const { data } = await admin
      .from("shots")
      .select("id, hit, voided_at, scored_by")
      .eq("entry_id", s.entryId)
      .eq("position", 1);
    expect(data).toHaveLength(2);
    const old = data!.find((x) => x.id === ins.data!.id)!;
    expect(old.voided_at).not.toBeNull();
    const fresh = data!.find((x) => x.id !== ins.data!.id)!;
    expect(fresh.voided_at).toBeNull();
    expect(fresh.hit).toBe(false);
    expect(fresh.scored_by).toBe(s.owner.id);
  });

  it("is refused for scorers and outsiders and changes nothing", async () => {
    const s = await scenario();
    const ins = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, true))
      .select("id")
      .single();
    for (const u of [s.scorer, s.outsider]) {
      const r = await u.client.rpc("correct_shot", {
        p_shot: ins.data!.id,
        p_hit: false,
      });
      expect(r.error).not.toBeNull();
    }
    const { data } = await admin
      .from("shots")
      .select("hit, voided_at")
      .eq("id", ins.data!.id)
      .single();
    expect(data).toMatchObject({ hit: true, voided_at: null });
  });

  it("is refused once the tournament is finished", async () => {
    const s = await scenario();
    const ins = await s.owner.client
      .from("shots")
      .insert(shot(s, 1, true))
      .select("id")
      .single();
    await advance(s.tournamentId, "finished");
    const r = await s.owner.client.rpc("correct_shot", {
      p_shot: ins.data!.id,
      p_hit: false,
    });
    expect(failure(r)).toMatch(/tournament_not_live/);
  });

  it("rejects a duplicate slot", async () => {
    const s = await scenario();
    const a = await s.scorer.client.from("shots").insert(shot(s, 2, true));
    expect(a.error).toBeNull();
    const b = await s.owner.client.from("shots").insert(shot(s, 2, false));
    expect(b.error?.code).toBe("23505");
  });
});

describe("shoot-off functions", () => {
  it("creates a shoot-off with members and round 1, then adds a round", async () => {
    const s = await scenario("open");
    const e2 = await createEntry(s.tournamentId, s.menId);
    await advance(s.tournamentId, "live");
    const base = { [s.entryId]: 30, [e2]: 30 };
    const c = await s.scorer.client.rpc("create_shootoff", {
      p_category: s.menId,
      p_entries: [s.entryId, e2],
      p_base_totals: base,
    });
    expect(c.error).toBeNull();
    const id = c.data as string;
    const r = await s.scorer.client.rpc("add_shootoff_round", {
      p_shootoff: id,
    });
    expect(r.error).toBeNull();
    expect(r.data).toBe(2);
    const members = await admin
      .from("shootoff_entries")
      .select("entry_id")
      .eq("shootoff_id", id);
    expect(members.data).toHaveLength(2);
  });

  it("refuses outsiders, single-entry and cross-category shoot-offs", async () => {
    const s = await scenario("open");
    const e2 = await createEntry(s.tournamentId, s.menId);
    const other = await createEntry(s.tournamentId, s.customId);
    await advance(s.tournamentId, "live");
    const args = (entries: string[]) => ({
      p_category: s.menId,
      p_entries: entries,
      p_base_totals: {},
    });
    const o = await s.outsider.client.rpc(
      "create_shootoff",
      args([s.entryId, e2]),
    );
    expect(o.error).not.toBeNull();
    const one = await s.scorer.client.rpc("create_shootoff", args([s.entryId]));
    expect(failure(one)).toMatch(/shootoff_too_small/);
    const cross = await s.scorer.client.rpc(
      "create_shootoff",
      args([s.entryId, other]),
    );
    expect(cross.error).not.toBeNull();
    const none = await admin
      .from("shootoffs")
      .select("id")
      .eq("tournament_id", s.tournamentId);
    expect(none.data).toHaveLength(0);
  });
});

describe("tournament_user_names and the audit log", () => {
  it("resolves acting users for scorers, refuses outsiders", async () => {
    const s = await scenario();
    await s.scorer.client.from("shots").insert(shot(s, 1, true));
    const ok = await s.owner.client.rpc("tournament_user_names", {
      p_tournament: s.tournamentId,
      p_ids: [s.scorer.id, s.outsider.id],
    });
    expect(ok.error).toBeNull();
    // The outsider never acted, so is not resolved.
    expect((ok.data as { user_id: string }[]).map((x) => x.user_id)).toEqual([
      s.scorer.id,
    ]);
    const no = await s.outsider.client.rpc("tournament_user_names", {
      p_tournament: s.tournamentId,
      p_ids: [s.scorer.id],
    });
    expect(no.error).not.toBeNull();
  });

  it("logs corrections for the owner and hides the log from scorers", async () => {
    const s = await scenario();
    const ins = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, true))
      .select("id")
      .single();
    await s.owner.client.rpc("correct_shot", {
      p_shot: ins.data!.id,
      p_hit: false,
    });
    const own = await s.owner.client
      .from("audit_log")
      .select("action, table_name")
      .eq("tournament_id", s.tournamentId)
      .eq("table_name", "shots");
    expect(own.data!.length).toBeGreaterThanOrEqual(3);
    const sc = await s.scorer.client
      .from("audit_log")
      .select("id")
      .eq("tournament_id", s.tournamentId);
    expect(sc.data).toHaveLength(0);
  });
});
