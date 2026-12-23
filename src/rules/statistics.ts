// Per-round statistics and placings round by round (PRD 8.5). Both take the
// categories of one view: one category, or several for the combined view.
import { categoryLeaderboard } from "./leaderboard";
import { rankEntries } from "./ranking";
import { roundPoints, type EntryInput } from "./scoring";
import type { PointsTable, RankedEntry, RoundDef, Shootoff } from "./types";

export interface StatisticsCategory {
  categoryId: string;
  entries: readonly (EntryInput & { name: string })[];
  rounds: readonly RoundDef[];
  points: PointsTable;
  shootoffs: readonly Shootoff[];
}

export type RoundCell =
  | {
      kind: "shot";
      points: number;
      hits: number;
      shots: number;
      /** "field": best of everyone shown; "category": best of its category only. */
      best: "field" | "category" | null;
    }
  | { kind: "forfeit" }
  /** The category has the round, but nothing is shot yet. */
  | { kind: "pending" }
  /** The category does not have the round. */
  | { kind: "none" };

export interface RoundTableRow extends RankedEntry {
  categoryId: string;
  /** One per column of the table. */
  cells: RoundCell[];
}

export interface RoundTable {
  /** `multiplier` is null when the categories disagree. */
  columns: { number: number; multiplier: number | null }[];
  rows: RoundTableRow[];
}

/** Ties keep separate lines and rows: points, then hits, then name. */
function byStanding(names: ReadonlyMap<string, string>) {
  return (a: RankedEntry, b: RankedEntry) =>
    Number(a.rank === null) - Number(b.rank === null) ||
    b.points - a.points ||
    b.hits - a.hits ||
    (names.get(a.entryId) ?? "").localeCompare(names.get(b.entryId) ?? "") ||
    a.entryId.localeCompare(b.entryId);
}

const namesOf = (categories: readonly StatisticsCategory[]) =>
  new Map(
    categories.flatMap((c) =>
      c.entries.map((e) => [e.entryId, e.name] as const),
    ),
  );

const roundCount = (categories: readonly StatisticsCategory[]) =>
  Math.max(0, ...categories.flatMap((c) => c.rounds.map((r) => r.number)));

/** The official standings of the view, shoot-offs included. */
function standings(categories: readonly StatisticsCategory[]) {
  return categories.flatMap(
    (c) => categoryLeaderboard(c.entries, c.rounds, c.points, c.shootoffs).rows,
  );
}

export function roundTable(
  categories: readonly StatisticsCategory[],
): RoundTable {
  const columns = Array.from(
    { length: roundCount(categories) },
    (_, i): RoundTable["columns"][number] => {
      const multipliers = new Set(
        categories.flatMap((c) =>
          c.rounds.filter((r) => r.number === i + 1).map((r) => r.multiplier),
        ),
      );
      return {
        number: i + 1,
        multiplier: multipliers.size === 1 ? [...multipliers][0]! : null,
      };
    },
  );

  const categoryOf = new Map<string, StatisticsCategory>();
  const inputs = new Map<string, EntryInput>();
  for (const c of categories)
    for (const e of c.entries) {
      categoryOf.set(e.entryId, c);
      inputs.set(e.entryId, e);
    }

  const rows: RoundTableRow[] = rankEntries(standings(categories))
    .sort(byStanding(namesOf(categories)))
    .map((stats) => {
      const category = categoryOf.get(stats.entryId)!;
      const input = inputs.get(stats.entryId)!;
      const cells = columns.map((column): RoundCell => {
        const round = category.rounds.find((r) => r.number === column.number);
        if (!round) return { kind: "none" };
        if (
          input.forfeits.some(
            (f) => f.voidedAt == null && f.round === round.number,
          )
        )
          return { kind: "forfeit" };
        const shots = input.shots.filter(
          (s) =>
            s.voidedAt == null &&
            s.round === round.number &&
            s.position <= round.targetLine.length,
        );
        if (shots.length === 0) return { kind: "pending" };
        return {
          kind: "shot",
          points: roundPoints(round, shots, category.points),
          hits: shots.filter((s) => s.hit).length,
          shots: shots.length,
          best: null,
        };
      });
      return { ...stats, categoryId: category.categoryId, cells };
    });

  // Best of each round: ties all count, a zero never does.
  columns.forEach((_, i) => {
    const max = (list: readonly RoundTableRow[]) =>
      Math.max(
        0,
        ...list.map((r) => {
          const cell = r.cells[i]!;
          return cell.kind === "shot" ? cell.points : 0;
        }),
      );
    const field = max(rows);
    const perCategory = new Map(
      categories.map((c) => [
        c.categoryId,
        max(rows.filter((r) => r.categoryId === c.categoryId)),
      ]),
    );
    for (const row of rows) {
      const cell = row.cells[i]!;
      if (cell.kind !== "shot" || cell.points === 0) continue;
      if (cell.points === field) cell.best = "field";
      else if (cell.points === perCategory.get(row.categoryId))
        cell.best = "category";
    }
  });

  return { columns, rows };
}

export interface Placing {
  /** 1-based height of the line: ties get separate positions. */
  position: number;
  /** The shared rank. */
  rank: number;
  /** The category has no such round: the entry keeps its total. */
  carried: boolean;
}

export interface Progression {
  /** Number of round columns. */
  rounds: number;
  /** A final column with the official result after a valid shoot-off. */
  shootoff: boolean;
  /** One per entry; `placings[i]` is column i, null where the entry is not ranked. */
  lines: {
    entryId: string;
    categoryId: string;
    placings: (Placing | null)[];
  }[];
}

/**
 * Placings after each round. A column ranks only the entries that finished all
 * rounds up to it; a category with fewer rounds stays in with its total.
 */
export function progression(
  categories: readonly StatisticsCategory[],
): Progression {
  const names = namesOf(categories);
  const rounds = roundCount(categories);
  const final = standings(categories);
  const shootoff = final.some((s) => s.shootoffPoints > 0);
  const lastRound = new Map(
    categories.map((c) => [c.categoryId, roundCount([c])]),
  );
  const lines: Progression["lines"] = categories.flatMap((c) =>
    c.entries.map((e) => ({
      entryId: e.entryId,
      categoryId: c.categoryId,
      placings: Array<Placing | null>(rounds + (shootoff ? 1 : 0)).fill(null),
    })),
  );
  const lineOf = new Map(lines.map((l) => [l.entryId, l]));

  const place = (
    column: number,
    members: readonly RankedEntry[],
    carried: (categoryId: string) => boolean,
  ) => {
    rankEntries(members)
      .filter((m) => m.rank !== null)
      .sort(byStanding(names))
      .forEach((m, i) => {
        const line = lineOf.get(m.entryId)!;
        line.placings[column] = {
          position: i + 1,
          rank: m.rank!,
          carried: carried(line.categoryId),
        };
      });
  };

  for (let n = 1; n <= rounds; n++) {
    const members = categories.flatMap(
      (c) =>
        categoryLeaderboard(c.entries, c.rounds, c.points, [], {
          afterRound: n,
        }).rows,
    );
    // Only carried totals left: nobody has reached this round yet.
    const reached = members.some(
      (m) =>
        m.rank !== null &&
        n <= lastRound.get(lineOf.get(m.entryId)!.categoryId)!,
    );
    if (!reached) break;
    place(n - 1, members, (id) => n > lastRound.get(id)!);
  }

  if (shootoff) {
    place(
      rounds,
      final.filter((s) => {
        const id = lineOf.get(s.entryId)!.categoryId;
        return (
          s.roundsFinished >=
          categories.find((c) => c.categoryId === id)!.rounds.length
        );
      }),
      (id) => rounds > lastRound.get(id)!,
    );
  }

  return { rounds, shootoff, lines };
}
