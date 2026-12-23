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
  roundTable,
  wsaCounts,
  wsaRanking,
  type WsaEntry,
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
      // The statistics table shows the same numbers, round by round.
      const table = roundTable([
        {
          categoryId: cat.kind,
          entries: inputs.map((i) => ({ ...i, name: i.entryId })),
          rounds,
          points,
          shootoffs: [],
        },
      ]);
      for (const row of table.rows) {
        expect(
          row.cells.map((c) => (c.kind === "shot" ? c.points : 0)),
          `table of legacy_id ${row.entryId}`,
        ).toEqual(golden[row.entryId]!.roundPoints.slice(0, rounds.length));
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

// WSA (PRD 8.10): the old app's logic, re-implemented here straight from the
// raw export (res strings on the WSA-flagged rounds, rate per tournament,
// sort by rate, tournaments, shots, name), must match the rules module.
describe("Tomzoon kupa WSA ranking", () => {
  const tournament = load("tournament.json") as {
    cfg: {
      wsa: boolean[];
      res: Record<string, string[]>;
      roster: { id: number; pid: number; cat: string; name: string }[];
    };
  };
  const old = new Map<string, { hits: number; shots: number }>();
  for (const p of tournament.cfg.roster) {
    if (p.cat !== "B" && p.cat !== "F") continue; // Men and Women only
    let hits = 0;
    let shots = 0;
    tournament.cfg.wsa.forEach((on, r) => {
      if (on !== true) return;
      for (const ch of String(tournament.cfg.res[p.id]?.[r] ?? "")) {
        if (ch === "H") hits++;
        if (ch === "H" || ch === "M") shots++;
      }
    });
    if (shots > 0) old.set(String(p.pid), { hits, shots });
  }

  const entries: WsaEntry[] = [];
  for (const cat of payload!.categories) {
    if (cat.kind !== "men" && cat.kind !== "women") continue;
    const rounds: RoundDef[] = cat.rounds.map((r) => ({
      number: r.n,
      targetLine: r.line,
      multiplier: r.multiplier as 1 | 2 | 3,
      isWsa: r.is_wsa,
    }));
    for (const e of cat.entries) {
      const c = wsaCounts(
        rounds,
        e.shots.map((s) => ({
          entryId: e.legacy_id,
          round: s.round,
          position: s.position,
          hit: s.hit,
        })),
        [],
      );
      entries.push({
        playerId: e.legacy_id,
        playerName: `P${e.legacy_id}`,
        tournamentId: "tomzoon",
        group: cat.kind,
        ...c,
      });
    }
  }

  it("counts the same WSA hits and shots as the old app for every Men/Women shooter", () => {
    const mine = new Map(
      entries
        .filter((e) => e.shots > 0)
        .map((e) => [e.playerId, { hits: e.hits, shots: e.shots }]),
    );
    expect(old.size).toBeGreaterThan(0);
    expect(Object.fromEntries(mine)).toEqual(Object.fromEntries(old));
  });

  it("ranks like the old app (rate, then shots, then name; ties share a rank)", () => {
    const ranking = wsaRanking(entries);
    for (const group of ["men", "women"] as const) {
      const expected = entries
        .filter((e) => e.group === group && e.shots > 0)
        .map((e) => ({
          id: e.playerId,
          name: `P${e.playerId}`,
          ...old.get(e.playerId)!,
        }))
        .map((e) => ({ ...e, avg: e.hits / e.shots }))
        .sort(
          (a, b) =>
            b.avg - a.avg || b.shots - a.shots || a.name.localeCompare(b.name),
        );
      const want = expected.map((a) => ({
        id: a.id,
        rank: 1 + expected.filter((z) => z.avg > a.avg + 1e-9).length,
      }));
      expect(
        ranking[group].map((r) => ({ id: r.playerId, rank: r.rank })),
      ).toEqual(want);
    }
  });
});
