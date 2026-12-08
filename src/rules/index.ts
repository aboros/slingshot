// Pure rules module (PRD section 8): scoring, ranking, shoot-off, round
// completion and WSA logic. It must stay free of React, Next.js and Supabase
// imports; ESLint enforces this (see eslint.config.mjs). The real logic lands in M1.

/** Points for one shot: target points x round multiplier, hits only (PRD 8.1). */
export function shotPoints(
  hit: boolean,
  targetPoints: number,
  multiplier: 1 | 2 | 3,
): number {
  return hit ? targetPoints * multiplier : 0;
}
