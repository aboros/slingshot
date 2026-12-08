import { computeCategoryStats, type EntryInput } from "./scoring";
import { rankEntries } from "./ranking";
import type { PointsTable, RankedEntry, RoundDef, Shootoff } from "./types";

export interface LeaderboardOptions {
  /** "after": count only rounds 1..afterRound and list only entries that finished them (PRD 8.5). */
  afterRound?: number | null;
  /** Count WSA-flagged rounds only. */
  wsaOnly?: boolean;
  /** Hide entries that finished fewer rounds (of the counted rounds). */
  minRounds?: number;
}

export interface Leaderboard {
  rows: RankedEntry[];
  /** Number of rounds counted, the denominator of "rounds finished". */
  totalRounds: number;
}

/**
 * The leaderboard of ONE category under the display options (PRD 8.5). Ranks
 * are computed among the listed entries only. Shoot-offs are final tie-breaks,
 * so they count only in the unrestricted live view.
 */
export function categoryLeaderboard(
  entries: readonly EntryInput[],
  rounds: readonly RoundDef[],
  points: PointsTable,
  shootoffs: readonly Shootoff[] = [],
  options: LeaderboardOptions = {},
): Leaderboard {
  const { afterRound = null, wsaOnly = false, minRounds = 0 } = options;
  const counted = rounds.filter(
    (r) =>
      (afterRound === null || r.number <= afterRound) && (!wsaOnly || r.isWsa),
  );
  const restricted = afterRound !== null || wsaOnly;
  const stats = computeCategoryStats(
    entries,
    counted,
    points,
    restricted ? [] : shootoffs,
  );
  const required = afterRound !== null ? counted.length : minRounds;
  const listed = stats.filter(
    (s) => s.roundsFinished >= Math.max(required, minRounds),
  );
  return { rows: rankEntries(listed), totalRounds: counted.length };
}
