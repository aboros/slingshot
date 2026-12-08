import { describe, expect, it } from "vitest";
import {
  admin,
  advance,
  anonClient,
  createEntry,
  createUser,
  failure,
  scenario,
  shot,
} from "./helpers";

const now = () => new Date().toISOString();

describe("shots: who may write", () => {
  it("lets assigned scorers, the owning organiser and admins record shots", async () => {
    const s = await scenario("open");
    const boss = await createUser("boss", { admin: true });
    const e2 = await createEntry(s.tournamentId, s.customId);
    await advance(s.tournamentId, "live");
    const results = [
      await s.scorer.client.from("shots").insert(shot(s, 1)),
      await s.owner.client.from("shots").insert(shot(s, 2)),
      await boss.client.from("shots").insert(shot(s, 3)),
      await s.scorer.client
        .from("shots")
        .insert({ ...shot(s, 1), entry_id: e2 }),
    ];
    results.forEach((r) => expect(r.error).toBeNull());
  });

  it("refuses unassigned users, other organisers, spectators and anonymous visitors", async () => {
    const s = await scenario("live");
    const other = await createUser("other", { organiser: true });
    for (const client of [s.outsider.client, other.client, anonClient()]) {
      const res = await client.from("shots").insert(shot(s, 1));
      expect(res.error).not.toBeNull();
    }
    const { count } = await admin
      .from("shots")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", s.tournamentId);
    expect(count).toBe(0);
  });

  it("does not let a scorer write to a tournament they are not assigned to", async () => {
    const mine = await scenario("live");
    const theirs = await scenario("live");
    const res = await mine.scorer.client.from("shots").insert(shot(theirs, 1));
    expect(res.error).not.toBeNull();
  });

  it("always records the real caller as the scorer", async () => {
    const s = await scenario("live");
    const res = await s.scorer.client
      .from("shots")
      .insert({ ...shot(s, 1), scored_by: s.owner.id })
      .select("scored_by")
      .single();
    expect(res.data?.scored_by).toBe(s.scorer.id);
  });

  it("lets everyone read shots of a Live tournament", async () => {
    const s = await scenario("live");
    await s.scorer.client.from("shots").insert(shot(s, 1));
    const res = await anonClient()
      .from("shots")
      .select("hit")
      .eq("tournament_id", s.tournamentId);
    expect(res.data).toEqual([{ hit: true }]);
  });
});

describe("shots: slot, line and state rules", () => {
  it("rejects a second write for the same slot, so parallel scorers cannot clash", async () => {
    const s = await scenario("live");
    const second = await createUser("scorer2");
    await admin
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: second.id });

    const [a, b] = await Promise.all([
      s.scorer.client.from("shots").insert(shot(s, 1, true)),
      second.client.from("shots").insert(shot(s, 1, false)),
    ]);
    const errors = [a.error, b.error].filter(Boolean);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toMatch(/shots_one_live_per_slot/);
  });

  it("lets two scorers record different shooters at the same time", async () => {
    const s = await scenario("open");
    const second = await createUser("scorer2");
    await admin
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: second.id });
    const e2 = await createEntry(s.tournamentId, s.customId);
    await advance(s.tournamentId, "live");
    const [a, b] = await Promise.all([
      s.scorer.client.from("shots").insert(shot(s, 1)),
      second.client.from("shots").insert({ ...shot(s, 1), entry_id: e2 }),
    ]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
  });

  it("allows the slot again after the shot is voided", async () => {
    const s = await scenario("live");
    const first = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, false))
      .select("id")
      .single();
    await s.scorer.client
      .from("shots")
      .update({ voided_at: now() })
      .eq("id", first.data!.id);
    const retry = await s.scorer.client.from("shots").insert(shot(s, 1, true));
    expect(retry.error).toBeNull();
  });

  it("rejects positions outside the target line and unknown rounds", async () => {
    const s = await scenario("live");
    expect(
      failure(await s.scorer.client.from("shots").insert(shot(s, 4))),
    ).toMatch(/position_out_of_range/);
    expect(
      failure(await s.scorer.client.from("shots").insert(shot(s, 1, true, 3))),
    ).toMatch(/round_not_found/);
    expect(
      (await s.scorer.client.from("shots").insert({ ...shot(s, 0) })).error,
    ).not.toBeNull();
  });

  it("accepts shots only while the tournament is Live", async () => {
    for (const to of ["open", "finished"] as const) {
      const s = await scenario(to);
      for (const client of [s.scorer.client, s.owner.client, admin]) {
        expect(failure(await client.from("shots").insert(shot(s, 1)))).toMatch(
          /tournament_not_live/,
        );
      }
    }
  });

  it("rejects shots inserted already voided", async () => {
    const s = await scenario("live");
    const res = await s.scorer.client
      .from("shots")
      .insert({ ...shot(s, 1), voided_at: now() });
    expect(failure(res)).toMatch(/already voided/);
  });
});

describe("shots: append-only", () => {
  it("never deletes, not even for the service role", async () => {
    const s = await scenario("live");
    const row = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1))
      .select("id")
      .single();
    expect(
      failure(await admin.from("shots").delete().eq("id", row.data!.id)),
    ).toMatch(/append-only/);
    const viaUser = await s.owner.client
      .from("shots")
      .delete()
      .eq("id", row.data!.id);
    expect(viaUser.error).not.toBeNull();
  });

  it("allows nothing but voiding", async () => {
    const s = await scenario("live");
    const row = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, false))
      .select("id")
      .single();
    const flip = await admin
      .from("shots")
      .update({ hit: true })
      .eq("id", row.data!.id);
    expect(failure(flip)).toMatch(/only allowed change is voiding/);
    const unvoidedFirst = await admin
      .from("shots")
      .update({ position: 2 })
      .eq("id", row.data!.id);
    expect(unvoidedFirst.error).not.toBeNull();
    const viaScorer = await s.scorer.client
      .from("shots")
      .update({ hit: true })
      .eq("id", row.data!.id);
    expect(viaScorer.error).not.toBeNull();

    const voided = await s.scorer.client
      .from("shots")
      .update({ voided_at: "2000-01-01T00:00:00Z" })
      .eq("id", row.data!.id)
      .select("voided_at, voided_by")
      .single();
    expect(voided.data?.voided_by).toBe(s.scorer.id);
    // The server clock is used, not the client's.
    expect(new Date(voided.data!.voided_at).getFullYear()).toBeGreaterThan(
      2020,
    );

    const again = await admin
      .from("shots")
      .update({ voided_at: null })
      .eq("id", row.data!.id);
    expect(again.error).not.toBeNull();
  });

  it("lets a scorer undo only the latest shot, while organisers and admins can correct any", async () => {
    const s = await scenario("live");
    const boss = await createUser("boss", { admin: true });
    const a = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1))
      .select("id")
      .single();
    const b = await s.scorer.client
      .from("shots")
      .insert(shot(s, 2))
      .select("id")
      .single();
    const c = await s.scorer.client
      .from("shots")
      .insert(shot(s, 3))
      .select("id")
      .single();

    const early = await s.scorer.client
      .from("shots")
      .update({ voided_at: now() })
      .eq("id", a.data!.id);
    expect(failure(early)).toMatch(/latest shot/);
    expect(
      (
        await s.scorer.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", c.data!.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await s.scorer.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", b.data!.id)
      ).error,
    ).toBeNull();
    // Now `a` is the latest live shot of the round.
    expect(
      (
        await s.scorer.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", a.data!.id)
      ).error,
    ).toBeNull();

    const x = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1))
      .select("id")
      .single();
    await s.scorer.client.from("shots").insert(shot(s, 2));
    expect(
      (
        await s.owner.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", x.data!.id)
      ).error,
    ).toBeNull();
    const y = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1))
      .select("id")
      .single();
    await s.scorer.client.from("shots").insert(shot(s, 3));
    expect(
      (
        await boss.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", y.data!.id)
      ).error,
    ).toBeNull();
  });

  it("lets only an admin correct scores after a reopen, and logs it", async () => {
    const s = await scenario("live");
    const boss = await createUser("boss", { admin: true });
    const row = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1, false))
      .select("id")
      .single();
    await s.owner.client
      .from("tournaments")
      .update({ status: "finished" })
      .eq("id", s.tournamentId);

    for (const client of [s.owner.client, s.scorer.client, boss.client]) {
      expect(
        failure(
          await client
            .from("shots")
            .update({ voided_at: now() })
            .eq("id", row.data!.id),
        ),
      ).toMatch(/tournament_not_live/);
    }

    await boss.client
      .from("tournaments")
      .update({ status: "live" })
      .eq("id", s.tournamentId);
    expect(
      (
        await boss.client
          .from("shots")
          .update({ voided_at: now() })
          .eq("id", row.data!.id)
      ).error,
    ).toBeNull();
    const fix = await boss.client.from("shots").insert(shot(s, 1, true));
    expect(fix.error).toBeNull();

    const { data: log } = await admin
      .from("audit_log")
      .select("actor, action")
      .eq("tournament_id", s.tournamentId)
      .eq("table_name", "shots");
    expect(
      log
        ?.filter((l) => l.actor === boss.id)
        .map((l) => l.action)
        .sort(),
    ).toEqual(["INSERT", "UPDATE"]);
    const status = await admin
      .from("audit_log")
      .select("actor")
      .eq("table_name", "tournaments")
      .eq("tournament_id", s.tournamentId);
    expect(status.data?.some((l) => l.actor === boss.id)).toBe(true);
  });
});

describe("forfeits", () => {
  it("records a forfeit and excludes shots for that round", async () => {
    const s = await scenario("live");
    const f = await s.scorer.client
      .from("forfeits")
      .insert({
        tournament_id: s.tournamentId,
        entry_id: s.entryId,
        round_number: 1,
      })
      .select("created_by")
      .single();
    expect(f.data?.created_by).toBe(s.scorer.id);
    expect(
      failure(await s.scorer.client.from("shots").insert(shot(s, 1))),
    ).toMatch(/round_forfeited/);
    // Another round is unaffected.
    expect(
      (await s.scorer.client.from("shots").insert(shot(s, 1, true, 2))).error,
    ).toBeNull();
    const dup = await s.scorer.client.from("forfeits").insert({
      tournament_id: s.tournamentId,
      entry_id: s.entryId,
      round_number: 1,
    });
    expect(failure(dup)).toMatch(/forfeits_one_live_per_round/);
  });

  it("cannot forfeit a round that already has shots, or one that does not exist", async () => {
    const s = await scenario("live");
    await s.scorer.client.from("shots").insert(shot(s, 1));
    const f = (round: number) =>
      s.scorer.client.from("forfeits").insert({
        tournament_id: s.tournamentId,
        entry_id: s.entryId,
        round_number: round,
      });
    expect(failure(await f(1))).toMatch(/round_has_shots/);
    expect(failure(await f(5))).toMatch(/round_not_found/);
  });

  it("is writable only by scorers/organisers/admins, only while Live, never deleted", async () => {
    const s = await scenario("live");
    const row = {
      tournament_id: s.tournamentId,
      entry_id: s.entryId,
      round_number: 1,
    };
    expect(
      (await s.outsider.client.from("forfeits").insert(row)).error,
    ).not.toBeNull();
    expect(
      (await anonClient().from("forfeits").insert(row)).error,
    ).not.toBeNull();

    const ok = await s.scorer.client
      .from("forfeits")
      .insert(row)
      .select("id")
      .single();
    expect(
      failure(await admin.from("forfeits").delete().eq("id", ok.data!.id)),
    ).toMatch(/append-only/);
    expect(
      failure(
        await admin
          .from("forfeits")
          .update({ round_number: 2 })
          .eq("id", ok.data!.id),
      ),
    ).toMatch(/only allowed change is voiding/);

    // Undo: the scorer who recorded it, or the organiser; not another scorer.
    const second = await createUser("scorer2");
    await admin
      .from("tournament_scorers")
      .insert({ tournament_id: s.tournamentId, user_id: second.id });
    expect(
      failure(
        await second.client
          .from("forfeits")
          .update({ voided_at: now() })
          .eq("id", ok.data!.id),
      ),
    ).toMatch(/recorded a forfeit/);
    expect(
      (
        await s.scorer.client
          .from("forfeits")
          .update({ voided_at: now() })
          .eq("id", ok.data!.id)
      ).error,
    ).toBeNull();
    // After undoing, the round can be shot again.
    expect(
      (await s.scorer.client.from("shots").insert(shot(s, 1))).error,
    ).toBeNull();

    const closed = await scenario("open");
    const late = await closed.owner.client.from("forfeits").insert({
      tournament_id: closed.tournamentId,
      entry_id: closed.entryId,
      round_number: 1,
    });
    expect(failure(late)).toMatch(/tournament_not_live/);
  });
});
