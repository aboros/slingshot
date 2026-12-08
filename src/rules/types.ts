// Plain data types for the rules module. No framework or database imports:
// callers map their rows (Supabase, fixtures, ...) into these shapes.

/** Target type: size in cm (3-8) or a special target (101-106 = S1-S6). */
export type TargetType = number;

/** Points per target type for one category. */
export type PointsTable = Readonly<Record<number, number>>;

export type Multiplier = 1 | 2 | 3;

export interface RoundDef {
  /** 1-based round number within the category. */
  number: number;
  /** Ordered target types; position p (1-based) shoots targetLine[p - 1]. */
  targetLine: readonly TargetType[];
  multiplier: Multiplier;
  isWsa: boolean;
}

export interface Shot {
  entryId: string;
  /** 1-based. */
  round: number;
  /** 1-based position within the round's target line. */
  position: number;
  hit: boolean;
  /** Non-null means voided; voided shots are ignored everywhere. */
  voidedAt?: string | null;
}

export interface Forfeit {
  entryId: string;
  round: number;
  voidedAt?: string | null;
}

export interface ShootoffShot {
  entryId: string;
  /** 1-based shoot-off round. */
  round: number;
  /** 1-based position within the category's first-round line. */
  position: number;
  hit: boolean;
  voidedAt?: string | null;
}

export interface Shootoff {
  id: string;
  /** Participating entries. */
  entryIds: readonly string[];
  /** Base totals (without any shoot-off) at creation time, by entry id. */
  baseTotals: Readonly<Record<string, number>>;
  shots: readonly ShootoffShot[];
}

export interface EntryStats {
  entryId: string;
  /** Base points plus valid shoot-off points. */
  points: number;
  basePoints: number;
  shootoffPoints: number;
  hits: number;
  shots: number;
  roundsFinished: number;
  /** hits / shots over non-forfeited rounds; null when there are no shots. */
  hitRate: number | null;
}

export interface RankedEntry extends EntryStats {
  /** 1 + number of entries with strictly more points; null when unranked. */
  rank: number | null;
}
