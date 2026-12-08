import type {
  EntryStats,
  Forfeit,
  PointsTable,
  RoundDef,
  Shot,
  Shootoff,
  ShootoffShot,
  Multiplier,
} from "./types";
import { isShootoffRoundComplete, isShootoffStale } from "./shootoff";

/** Points for one shot: target points x round multiplier, hits only (PRD 8.1). */
export function shotPoints(
  hit: boolean,
  targetPoints: number,
  multiplier: Multiplier,
): number {
  return hit ? targetPoints * multiplier : 0;
}

const live = <T extends { voidedAt?: string | null }>(x: T) =>
  x.voidedAt == null;

function pointsFor(points: PointsTable, target: number): number {
  const p = points[target];
  if (p === undefined)
    throw new Error(`No points defined for target ${target}`);
  return p;
}

/** Points of shoot-off shots: first-round line and multiplier of the category. */
export function shootoffShotsPoints(
  shots: readonly ShootoffShot[],
  firstRound: RoundDef,
  points: PointsTable,
): number {
  let total = 0;
  for (const s of shots) {
    if (!live(s)) continue;
    const target = firstRound.targetLine[s.position - 1];
    if (target === undefined) continue;
    total += shotPoints(
      s.hit,
      pointsFor(points, target),
      firstRound.multiplier,
    );
  }
  return total;
}

/** True if every position of the round has a live shot, or the round is forfeited. */
export function isRoundFinished(
  round: RoundDef,
  shots: readonly Shot[],
  forfeits: readonly Forfeit[],
): boolean {
  if (forfeits.some((f) => live(f) && f.round === round.number)) return true;
  const seen = new Set<number>();
  for (const s of shots) {
    if (live(s) && s.round === round.number) seen.add(s.position);
  }
  for (let p = 1; p <= round.targetLine.length; p++) {
    if (!seen.has(p)) return false;
  }
  return true;
}

/** The first round (by number) that is not finished, or null if all are. */
export function nextUnfinishedRound(
  rounds: readonly RoundDef[],
  shots: readonly Shot[],
  forfeits: readonly Forfeit[],
): number | null {
  const sorted = [...rounds].sort((a, b) => a.number - b.number);
  for (const r of sorted) {
    if (!isRoundFinished(r, shots, forfeits)) return r.number;
  }
  return null;
}

export interface EntryInput {
  entryId: string;
  /** All shots of this entry (voided ones are ignored). */
  shots: readonly Shot[];
  forfeits: readonly Forfeit[];
}

/**
 * Derived values for one entry (PRD 4.4, 8.1). `shootoffs` are the shoot-offs
 * of the entry's category that include this entry; stale ones are ignored.
 * `currentBaseTotals` (entry id to base points) is needed to detect staleness;
 * when omitted, shoot-offs are trusted.
 */
export function computeEntryStats(
  input: EntryInput,
  rounds: readonly RoundDef[],
  points: PointsTable,
  shootoffs: readonly Shootoff[] = [],
  currentBaseTotals?: Readonly<Record<string, number>>,
): EntryStats {
  const byNumber = new Map(rounds.map((r) => [r.number, r]));
  const forfeited = new Set(input.forfeits.filter(live).map((f) => f.round));
  let basePoints = 0;
  let hits = 0;
  let shotCount = 0;
  for (const s of input.shots) {
    if (!live(s) || forfeited.has(s.round)) continue;
    const round = byNumber.get(s.round);
    const target = round?.targetLine[s.position - 1];
    if (!round || target === undefined) continue;
    shotCount++;
    if (s.hit) hits++;
    basePoints += shotPoints(
      s.hit,
      pointsFor(points, target),
      round.multiplier,
    );
  }
  const first = [...rounds].sort((a, b) => a.number - b.number)[0];
  let shootoffPoints = 0;
  if (first) {
    for (const so of shootoffs) {
      if (!so.entryIds.includes(input.entryId)) continue;
      if (currentBaseTotals && isShootoffStale(so, currentBaseTotals)) continue;
      // Like the old app, a shoot-off round only counts once every
      // participant has shot its whole line.
      const doneRounds = new Set(
        so.shots
          .map((s) => s.round)
          .filter((r) =>
            isShootoffRoundComplete(so, r, first.targetLine.length),
          ),
      );
      shootoffPoints += shootoffShotsPoints(
        so.shots.filter(
          (s) => s.entryId === input.entryId && doneRounds.has(s.round),
        ),
        first,
        points,
      );
    }
  }
  const roundsFinished = rounds.filter((r) =>
    isRoundFinished(
      r,
      input.shots.filter((s) => s.entryId === input.entryId),
      input.forfeits,
    ),
  ).length;
  return {
    entryId: input.entryId,
    points: basePoints + shootoffPoints,
    basePoints,
    shootoffPoints,
    hits,
    shots: shotCount,
    roundsFinished,
    hitRate: shotCount === 0 ? null : hits / shotCount,
  };
}

/**
 * Stats for all entries of ONE category. Computes base totals first so stale
 * shoot-offs are detected, then adds valid shoot-off points.
 */
export function computeCategoryStats(
  entries: readonly EntryInput[],
  rounds: readonly RoundDef[],
  points: PointsTable,
  shootoffs: readonly Shootoff[] = [],
): EntryStats[] {
  const base = entries.map((e) => computeEntryStats(e, rounds, points));
  const baseTotals = Object.fromEntries(
    base.map((s) => [s.entryId, s.basePoints]),
  );
  return entries.map((e) =>
    computeEntryStats(e, rounds, points, shootoffs, baseTotals),
  );
}

/**
 * The position the scorer should record next in a round: the lowest position
 * without a live shot, or null when the line is complete. `shots` are the
 * entry's shots (other rounds are ignored).
 */
export function nextPosition(
  round: RoundDef,
  shots: readonly Shot[],
): number | null {
  const seen = new Set(
    shots
      .filter((s) => live(s) && s.round === round.number)
      .map((s) => s.position),
  );
  for (let p = 1; p <= round.targetLine.length; p++) {
    if (!seen.has(p)) return p;
  }
  return null;
}

/** Points of one round for one entry (live shots only, multiplier applied). */
export function roundPoints(
  round: RoundDef,
  shots: readonly Shot[],
  points: PointsTable,
): number {
  let total = 0;
  for (const s of shots) {
    if (!live(s) || s.round !== round.number) continue;
    const target = round.targetLine[s.position - 1];
    if (target === undefined) continue;
    total += shotPoints(s.hit, pointsFor(points, target), round.multiplier);
  }
  return total;
}
