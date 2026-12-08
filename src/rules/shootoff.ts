import type { EntryStats, Shootoff } from "./types";

/** Stale when any member's current base total differs from the captured one (PRD 8.4). */
export function isShootoffStale(
  shootoff: Pick<Shootoff, "entryIds" | "baseTotals">,
  currentBaseTotals: Readonly<Record<string, number>>,
): boolean {
  return shootoff.entryIds.some(
    (id) => shootoff.baseTotals[id] !== currentBaseTotals[id],
  );
}

/**
 * Groups of entries tied on a rank within one category for which a shoot-off
 * may be offered (PRD 8.4): 2+ entries sharing a rank, all having finished all
 * rounds. `ranked` is one category's ranked entries; `totalRounds` is its
 * round count. Entries already part of an existing, valid shoot-off are still
 * returned if they remain tied (that is how a further round is offered).
 */
export function shootoffCandidates(
  ranked: readonly (EntryStats & { rank: number | null })[],
  totalRounds: number,
): string[][] {
  const byRank = new Map<number, string[]>();
  for (const e of ranked) {
    if (e.rank === null) continue;
    const g = byRank.get(e.rank) ?? [];
    g.push(e.entryId);
    byRank.set(e.rank, g);
  }
  const done = new Set(
    ranked.filter((e) => e.roundsFinished >= totalRounds).map((e) => e.entryId),
  );
  return [...byRank.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, ids]) => ids)
    .filter((ids) => ids.length > 1 && ids.every((id) => done.has(id)));
}

/**
 * A shoot-off round is complete when every participant has a live shot on
 * every position of the first-round line.
 */
export function isShootoffRoundComplete(
  shootoff: Shootoff,
  round: number,
  lineLength: number,
): boolean {
  return shootoff.entryIds.every((id) => {
    const seen = new Set(
      shootoff.shots
        .filter(
          (s) => s.voidedAt == null && s.entryId === id && s.round === round,
        )
        .map((s) => s.position),
    );
    for (let p = 1; p <= lineLength; p++) if (!seen.has(p)) return false;
    return true;
  });
}

/**
 * After a complete round, which participants are still tied with another
 * participant on (base + shoot-off) points? Empty means the tie is resolved;
 * otherwise another round should be offered to exactly these entries.
 * `shootoffPointsByEntry` is each member's total shoot-off points so far.
 */
export function remainingTies(
  shootoff: Pick<Shootoff, "entryIds" | "baseTotals">,
  shootoffPointsByEntry: Readonly<Record<string, number>>,
): string[] {
  const total = (id: string) =>
    (shootoff.baseTotals[id] ?? 0) + (shootoffPointsByEntry[id] ?? 0);
  const counts = new Map<number, string[]>();
  for (const id of shootoff.entryIds) {
    const g = counts.get(total(id)) ?? [];
    g.push(id);
    counts.set(total(id), g);
  }
  return [...counts.values()].filter((g) => g.length > 1).flat();
}
