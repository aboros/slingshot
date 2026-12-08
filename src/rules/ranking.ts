import type { EntryStats, RankedEntry } from "./types";

/**
 * Ranking within a category (PRD 8.1): display order is points desc, then hits
 * desc, then entry id (stable). Rank = 1 + entries with strictly more points,
 * so ties share a rank. An entry with no shots is not ranked (rank null) and
 * sorts last.
 */
export function rankEntries(stats: readonly EntryStats[]): RankedEntry[] {
  const ranked = stats.filter((s) => s.shots > 0 || s.shootoffPoints > 0);
  const rankedIds = new Set(ranked.map((s) => s.entryId));
  const cmp = (a: EntryStats, b: EntryStats) =>
    b.points - a.points ||
    b.hits - a.hits ||
    a.entryId.localeCompare(b.entryId);
  const out: RankedEntry[] = [];
  for (const s of [...stats].sort(cmp)) {
    out.push({
      ...s,
      rank: rankedIds.has(s.entryId)
        ? 1 + ranked.filter((o) => o.points > s.points).length
        : null,
    });
  }
  // Unranked entries sort last.
  return out.sort((a, b) => Number(a.rank === null) - Number(b.rank === null));
}
