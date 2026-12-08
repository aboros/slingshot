import { describe, expect, it } from "vitest";
import { anonClient, scenario, shot } from "./helpers";

// PRD 11: verify that an anonymous reader (the public leaderboard) receives
// Realtime changes for a public tournament, under RLS.
describe("realtime for anonymous readers", () => {
  it("delivers shot inserts and voids of a Live tournament to the anon role within ~2 seconds", async () => {
    const s = await scenario("live");
    const anon = anonClient();
    const events: { type: string; at: number }[] = [];

    const channel = anon.channel(`shots-${s.tournamentId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "shots",
        filter: `tournament_id=eq.${s.tournamentId}`,
      },
      (payload) => events.push({ type: payload.eventType, at: Date.now() }),
    );

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("subscribe timed out")),
        10000,
      );
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timer);
          resolve();
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timer);
          reject(new Error(`realtime status ${status}`));
        }
      });
    });

    // Finding for M5: the SUBSCRIBED status can arrive slightly before the
    // server has started streaming changes for this subscription, and a write
    // in that gap is not delivered. The leaderboard therefore has to subscribe
    // first and load the current shots afterwards (and re-sync on reconnect),
    // never load-then-subscribe. Here we just wait out the gap.
    await new Promise((r) => setTimeout(r, 1000));

    const started = Date.now();
    const inserted = await s.scorer.client
      .from("shots")
      .insert(shot(s, 1))
      .select("id")
      .single();
    expect(inserted.error).toBeNull();

    await expect
      .poll(() => events.length, { timeout: 5000, interval: 50 })
      .toBeGreaterThanOrEqual(1);
    expect(events[0].type).toBe("INSERT");
    expect(events[0].at - started).toBeLessThan(2000);

    await s.scorer.client
      .from("shots")
      .update({ voided_at: new Date().toISOString() })
      .eq("id", inserted.data!.id);
    await expect
      .poll(() => events.some((e) => e.type === "UPDATE"), {
        timeout: 5000,
        interval: 50,
      })
      .toBe(true);

    await anon.removeChannel(channel);
  }, 30000);
});
