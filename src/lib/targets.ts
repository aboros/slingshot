// Target catalogue (PRD 4.2): six sizes in cm and six special targets S1-S6.
export const SIZE_TARGETS = [3, 4, 5, 6, 7, 8] as const;
export const SPECIAL_TARGETS = [101, 102, 103, 104, 105, 106] as const;
export const ALL_TARGETS: readonly number[] = [
  ...SIZE_TARGETS,
  ...SPECIAL_TARGETS,
];

export const DEFAULT_POINTS: Record<number, number> = {
  3: 15,
  4: 10,
  5: 8,
  6: 6,
  7: 4,
  8: 2,
  101: 10,
  102: 10,
  103: 10,
  104: 10,
  105: 10,
  106: 10,
};

/** "8 cm" for sizes, "S1".."S6" for specials. Not natural language, so not translated. */
export function targetLabel(t: number): string {
  return t > 100 ? `S${t - 100}` : `${t} cm`;
}

export type RoundInput = {
  line: number[];
  multiplier: 1 | 2 | 3;
  isWsa: boolean;
};
