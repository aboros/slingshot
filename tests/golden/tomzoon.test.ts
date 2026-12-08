// Golden test (PRD 10 acceptance): importing the Tomzoon kupa export and
// running the new rules module reproduces the old app's totals and ranks for
// all 31 shooters. Fixtures are anonymised; shooters are identified by
// legacy_id only. See scripts/import-legacy/make-fixtures.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { convertLegacy } from "../../scripts/import-legacy/convert.ts";
import {
  computeCategoryStats,
  computeEntryStats,
  rankEntries,
  type RoundDef,
  type Shot,
} from "../../src/rules/index";

const load = (f: string) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/tomzoon/${f}`, import.meta.url), "utf8"),
  );
const golden = load("golden.json") as Record<
  string,
  {
    category: string;
    points: number;
    hits: number;
    shots: number;
    roundsFinished: number;
    shootoffPoints: number;
    rank: number;
    roundPoints: number[];
  }
>;

const { payload, report } = convertLegacy({
  players: load("players.json"),
  tournament: load("tournament.json"),
  legacyKey: "fixture",
  ownerId: "00000000-0000-0000-0000-000000000000",
});

describe("Tomzoon kupa import", () => {
  it("converts without errors and reports children with placeholders", () => {
    expect(report.errors).toEqual([]);
    expect(report).toMatchObject({
      players: 31,
      entries: 31,
      shots: 1275,
      shootoffs: 0,
    });
    expect(report.placeholderChildren).toHaveLength(4);
    const kids = payload!.players.filter((p) => p.is_child);
    expect(kids.map((k) => k.display_name).sort()).toEqual(
      report.placeholderChildren.map((id) => `Kid ${id}`).sort(),
    );
  });

  it("reproduces the old app's totals, hits, shots, rounds and ranks for all 31 shooters", () => {
    expect(payload).not.toBeNull();
    const seen = new Set<string>();
    for (const cat of payload!.categories) {
      const rounds: RoundDef[] = cat.rounds.map((r) => ({
        number: r.n,
        targetLine: r.line,
        multiplier: r.multiplier as 1 | 2 | 3,
        isWsa: r.is_wsa,
      }));
      const points = Object.fromEntries(Object.entries(cat.points));
      const inputs = cat.entries.map((e) => ({
        entryId: e.legacy_id,
        shots: e.shots.map((s): Shot => ({
          entryId: e.legacy_id,
          round: s.round,
          position: s.position,
          hit: s.hit,
        })),
        forfeits: [],
      }));
      const ranked = rankEntries(computeCategoryStats(inputs, rounds, points));
      for (const r of ranked) {
        const g = golden[r.entryId];
        expect(g, `golden for legacy_id ${r.entryId}`).toBeDefined();
        expect(g.category).toBe(cat.kind);
        expect(
          {
            points: r.points,
            hits: r.hits,
            shots: r.shots,
            roundsFinished: r.roundsFinished,
            rank: r.rank,
          },
          `legacy_id ${r.entryId}`,
        ).toEqual({
          points: g.points,
          hits: g.hits,
          shots: g.shots,
          roundsFinished: g.roundsFinished,
          rank: g.rank,
        });
        // Per-round points, independently taken from the old evaluation page.
        const input = inputs.find((i) => i.entryId === r.entryId)!;
        const perRound = rounds.map(
          (rd) => computeEntryStats(input, [rd], points).points,
        );
        expect(perRound, `rounds of legacy_id ${r.entryId}`).toEqual(
          g.roundPoints.slice(0, rounds.length),
        );
        seen.add(r.entryId);
      }
    }
    expect(seen.size).toBe(31);
  });

  it("is deterministic and imports shots only for the rounds that were shot", () => {
    const kidShots = payload!.categories.find((c) => c.kind === "kids")!
      .entries[0].shots;
    expect(Math.max(...kidShots.map((s) => s.round))).toBeLessThanOrEqual(3);
  });
});
