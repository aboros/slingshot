import { describe, expect, it } from "vitest";
import {
  computeCategoryStats,
  categoryLeaderboard,
  computeEntryStats,
  isRoundFinished,
  isShootoffRoundComplete,
  isShootoffStale,
  nextPosition,
  nextUnfinishedRound,
  rankEntries,
  remainingTies,
  roundPoints,
  shootoffCandidates,
  wsaCounts,
  wsaRanking,
  type RoundDef,
  type Shot,
} from "./index";

const points = { 5: 10, 6: 8, 7: 5, 101: 20 };
const rounds: RoundDef[] = [
  { number: 1, targetLine: [5, 6, 7], multiplier: 1, isWsa: true },
  { number: 2, targetLine: [5, 101], multiplier: 2, isWsa: false },
];
const shot = (
  entryId: string,
  round: number,
  position: number,
  hit: boolean,
  voidedAt: string | null = null,
): Shot => ({ entryId, round, position, hit, voidedAt });

describe("entry stats", () => {
  it("sums hit points times multiplier, ignoring misses and voided shots", () => {
    const s = computeEntryStats(
      {
        entryId: "a",
        shots: [
          shot("a", 1, 1, true), // 10
          shot("a", 1, 2, false),
          shot("a", 1, 3, true, "2026-01-01"), // voided
          shot("a", 2, 1, true), // 20
          shot("a", 2, 2, true), // 40
        ],
        forfeits: [],
      },
      rounds,
      points,
    );
    expect(s).toMatchObject({
      points: 70,
      hits: 3,
      shots: 4,
      roundsFinished: 1,
    });
    expect(s.hitRate).toBe(0.75);
  });

  it("a forfeited round scores 0, is finished and is not a miss", () => {
    const s = computeEntryStats(
      {
        entryId: "a",
        shots: [shot("a", 1, 1, true)],
        forfeits: [{ entryId: "a", round: 2 }],
      },
      rounds,
      points,
    );
    expect(s.points).toBe(10);
    expect(s.roundsFinished).toBe(1 /* round 2 only; round 1 incomplete */);
    expect(s.shots).toBe(1);
    expect(s.hitRate).toBe(1);
  });

  it("ignores shots in a forfeited round for the hit rate", () => {
    const s = computeEntryStats(
      {
        entryId: "a",
        shots: [shot("a", 1, 1, false), shot("a", 2, 1, true)],
        forfeits: [{ entryId: "a", round: 1 }],
      },
      rounds,
      points,
    );
    expect(s.shots).toBe(1);
  });

  it("throws on a target without points", () => {
    expect(() =>
      computeEntryStats(
        { entryId: "a", shots: [shot("a", 1, 1, true)], forfeits: [] },
        rounds,
        {},
      ),
    ).toThrow(/No points/);
  });
});

describe("round completion", () => {
  const r = rounds[0];
  it("needs every position", () => {
    expect(
      isRoundFinished(r, [shot("a", 1, 1, true), shot("a", 1, 2, false)], []),
    ).toBe(false);
    expect(
      isRoundFinished(
        r,
        [1, 2, 3].map((p) => shot("a", 1, p, false)),
        [],
      ),
    ).toBe(true);
  });
  it("a voided shot reopens the position", () => {
    expect(
      isRoundFinished(
        r,
        [
          shot("a", 1, 1, true),
          shot("a", 1, 2, true),
          shot("a", 1, 3, true, "x"),
        ],
        [],
      ),
    ).toBe(false);
  });
  it("forfeit finishes the round; suggests next unfinished round", () => {
    expect(isRoundFinished(r, [], [{ entryId: "a", round: 1 }])).toBe(true);
    expect(nextUnfinishedRound(rounds, [], [{ entryId: "a", round: 1 }])).toBe(
      2,
    );
    expect(
      nextUnfinishedRound(
        rounds,
        [],
        [1, 2].map((n) => ({ entryId: "a", round: n })),
      ),
    ).toBeNull();
  });
});

describe("ranking", () => {
  const mk = (entryId: string, pts: number, hits: number, shots = 3) => ({
    entryId,
    points: pts,
    basePoints: pts,
    shootoffPoints: 0,
    hits,
    shots,
    roundsFinished: 2,
    hitRate: shots ? hits / shots : null,
  });
  it("ties share a rank, the next rank skips", () => {
    const r = rankEntries([
      mk("a", 10, 1),
      mk("b", 30, 2),
      mk("c", 30, 3),
      mk("d", 5, 1),
    ]);
    expect(r.map((x) => [x.entryId, x.rank])).toEqual([
      ["c", 1],
      ["b", 1],
      ["a", 3],
      ["d", 4],
    ]);
  });
  it("hits only affect display order, not rank", () => {
    const r = rankEntries([mk("a", 10, 1), mk("b", 10, 5)]);
    expect(r[0].entryId).toBe("b");
    expect(r.map((x) => x.rank)).toEqual([1, 1]);
  });
  it("entries without shots are unranked and last", () => {
    const r = rankEntries([mk("z", 0, 0, 0), mk("a", 0, 0, 3)]);
    expect(r.map((x) => [x.entryId, x.rank])).toEqual([
      ["a", 1],
      ["z", null],
    ]);
  });
});

describe("shoot-off", () => {
  const full = (id: string, hit: boolean) =>
    [1, 2, 3]
      .map((p) => shot(id, 1, p, hit))
      .concat([1, 2].map((p) => shot(id, 2, p, hit)));
  const entries = ["a", "b", "c"].map((id) => ({
    entryId: id,
    shots: full(id, id !== "c"),
    forfeits: [],
  }));

  it("offered only for ties where everyone has finished all rounds", () => {
    const ranked = rankEntries(computeCategoryStats(entries, rounds, points));
    expect(shootoffCandidates(ranked, 2)).toEqual([["a", "b"]]);
    const partial = rankEntries(
      computeCategoryStats(
        [{ ...entries[0], shots: entries[0].shots.slice(1) }, entries[1]],
        rounds,
        points,
      ),
    );
    expect(shootoffCandidates(partial, 2)).toEqual([]);
  });

  it("adds shoot-off points at the first-round line and multiplier, kept separate", () => {
    const base = computeCategoryStats(entries, rounds, points);
    const so = {
      id: "s1",
      entryIds: ["a", "b"],
      baseTotals: { a: base[0].basePoints, b: base[1].basePoints },
      shots: [
        { entryId: "a", round: 1, position: 1, hit: true }, // 10 x 1
        { entryId: "a", round: 1, position: 2, hit: true }, // 8
        { entryId: "a", round: 1, position: 3, hit: false },
        { entryId: "b", round: 1, position: 1, hit: true },
        { entryId: "b", round: 1, position: 2, hit: false },
        { entryId: "b", round: 1, position: 3, hit: false },
        // Round 2 is incomplete (b has not shot): it does not count yet.
        { entryId: "a", round: 2, position: 1, hit: true },
      ],
    };
    const stats = computeCategoryStats(entries, rounds, points, [so]);
    expect(stats[0]).toMatchObject({
      shootoffPoints: 18,
      points: base[0].basePoints + 18,
    });
    expect(stats[1].shootoffPoints).toBe(10);
    expect(stats[2].shootoffPoints).toBe(0);
    const r = rankEntries(stats);
    expect(r.find((x) => x.entryId === "a")!.rank).toBe(1);
    expect(r.find((x) => x.entryId === "b")!.rank).toBe(2);
  });

  it("is stale and ignored once a base total changes", () => {
    const base = computeCategoryStats(entries, rounds, points);
    const so = {
      id: "s1",
      entryIds: ["a", "b"],
      baseTotals: { a: base[0].basePoints, b: base[1].basePoints },
      shots: [{ entryId: "a", round: 1, position: 1, hit: true }],
    };
    expect(
      isShootoffStale(so, { a: so.baseTotals.a, b: so.baseTotals.b }),
    ).toBe(false);
    const edited = entries.map((e) =>
      e.entryId === "a"
        ? {
            ...e,
            shots: e.shots.map((s, i) => (i === 0 ? { ...s, hit: false } : s)),
          }
        : e,
    );
    const stats = computeCategoryStats(edited, rounds, points, [so]);
    expect(stats[0].shootoffPoints).toBe(0);
  });

  it("detects round completion and remaining ties", () => {
    const so = {
      id: "s1",
      entryIds: ["a", "b"],
      baseTotals: { a: 70, b: 70 },
      shots: [1, 2, 3].flatMap((p) => [
        { entryId: "a", round: 1, position: p, hit: true },
        { entryId: "b", round: 1, position: p, hit: p === 1 },
      ]),
    };
    expect(isShootoffRoundComplete(so, 1, 3)).toBe(true);
    expect(isShootoffRoundComplete(so, 2, 3)).toBe(false);
    expect(remainingTies(so, { a: 23, b: 10 })).toEqual([]);
    expect(remainingTies(so, { a: 10, b: 10 })).toEqual(["a", "b"]);
  });
});

describe("WSA", () => {
  it("counts only WSA rounds and excludes forfeits", () => {
    const wsaRounds = rounds.map((r) => ({ ...r, isWsa: true }));
    expect(
      wsaCounts(
        rounds,
        [shot("a", 1, 1, true), shot("a", 1, 2, false), shot("a", 2, 1, true)],
        [],
      ),
    ).toEqual({ hits: 1, shots: 2 });
    expect(
      wsaCounts(
        wsaRounds,
        [shot("a", 1, 1, true), shot("a", 2, 1, false)],
        [{ entryId: "a", round: 2 }],
      ),
    ).toEqual({ hits: 1, shots: 1 });
  });

  it("averages per-tournament rates unweighted and ranks per group", () => {
    const e = (
      playerId: string,
      playerName: string,
      tournamentId: string,
      hits: number,
      shots: number,
      group: "men" | "women" = "men",
    ) => ({ playerId, playerName, tournamentId, group, hits, shots });
    const res = wsaRanking([
      e("p1", "Ann", "t1", 9, 10), // 0.9
      e("p1", "Ann", "t2", 1, 10), // 0.1 -> avg 0.5
      e("p2", "Bob", "t1", 50, 100), // 0.5 single tournament
      e("p3", "Cy", "t1", 0, 0), // skipped
      e("p4", "Di", "t1", 5, 10, "women"),
    ]);
    expect(res.men.map((r) => [r.playerId, r.rank])).toEqual([
      ["p1", 1],
      ["p2", 1],
    ]);
    expect(res.men[0].tournaments).toBe(2); // tie on average -> more tournaments first
    expect(res.men.some((r) => r.playerId === "p3")).toBe(false);
    expect(res.women).toHaveLength(1);
  });
});

describe("nextPosition and roundPoints", () => {
  const r2 = rounds[1];
  it("finds the lowest open position, ignoring voided shots", () => {
    expect(nextPosition(r2, [])).toBe(1);
    expect(nextPosition(r2, [shot("a", 2, 1, true)])).toBe(2);
    expect(
      nextPosition(r2, [
        shot("a", 2, 1, true, "2026-01-01"),
        shot("a", 2, 2, false),
      ]),
    ).toBe(1);
    expect(
      nextPosition(r2, [shot("a", 2, 1, true), shot("a", 2, 2, false)]),
    ).toBeNull();
  });
  it("sums a round's points with the multiplier", () => {
    expect(
      roundPoints(
        r2,
        [shot("a", 2, 1, true), shot("a", 2, 2, true), shot("a", 1, 1, true)],
        points,
      ),
    ).toBe((10 + 20) * 2);
  });
});

describe("categoryLeaderboard", () => {
  const input = (id: string, rs: [number, number, boolean][]) => ({
    entryId: id,
    shots: rs.map(([r, p, h]) => shot(id, r, p, h)),
    forfeits: [],
  });
  const a = input("a", [
    [1, 1, true],
    [1, 2, true],
    [1, 3, true],
    [2, 1, true],
    [2, 2, true],
  ]);
  const b = input("b", [
    [1, 1, true],
    [1, 2, false],
    [1, 3, false],
  ]);

  it("lists everyone in the live view", () => {
    const lb = categoryLeaderboard([a, b], rounds, points);
    expect(lb.rows.map((r) => r.entryId)).toEqual(["a", "b"]);
    expect(lb.totalRounds).toBe(2);
  });

  it("after round 1 lists only entries that finished it and ignores later rounds", () => {
    const lb = categoryLeaderboard([a, b], rounds, points, [], {
      afterRound: 1,
    });
    expect(lb.totalRounds).toBe(1);
    expect(lb.rows.map((r) => [r.entryId, r.points])).toEqual([
      ["a", 23],
      ["b", 10],
    ]);
    const after2 = categoryLeaderboard([a, b], rounds, points, [], {
      afterRound: 2,
    });
    expect(after2.rows.map((r) => r.entryId)).toEqual(["a"]);
  });

  it("counts WSA rounds only and applies the minimum rounds filter", () => {
    const wsa = categoryLeaderboard([a, b], rounds, points, [], {
      wsaOnly: true,
    });
    expect(wsa.totalRounds).toBe(1);
    expect(wsa.rows.find((r) => r.entryId === "a")?.points).toBe(23);
    const min = categoryLeaderboard([a, b], rounds, points, [], {
      minRounds: 2,
    });
    expect(min.rows.map((r) => r.entryId)).toEqual(["a"]);
  });

  it("ranks only the listed entries", () => {
    const lb = categoryLeaderboard([a, b], rounds, points, [], {
      minRounds: 2,
    });
    expect(lb.rows[0].rank).toBe(1);
  });
});
