import type { Forfeit, RoundDef, Shot } from "./types";

export type WsaGroup = "men" | "women";

/** WSA hits and shots of one entry: WSA-flagged rounds only, forfeits excluded (PRD 8.10). */
export function wsaCounts(
  rounds: readonly RoundDef[],
  shots: readonly Shot[],
  forfeits: readonly Forfeit[],
): { hits: number; shots: number } {
  const wsa = new Set(rounds.filter((r) => r.isWsa).map((r) => r.number));
  const forfeited = new Set(
    forfeits.filter((f) => f.voidedAt == null).map((f) => f.round),
  );
  let hits = 0;
  let count = 0;
  for (const s of shots) {
    if (s.voidedAt != null || !wsa.has(s.round) || forfeited.has(s.round))
      continue;
    count++;
    if (s.hit) hits++;
  }
  return { hits, shots: count };
}

/** One entry's WSA figures in one tournament, for a generic Men/Women category. */
export interface WsaEntry {
  playerId: string;
  playerName: string;
  tournamentId: string;
  group: WsaGroup;
  hits: number;
  shots: number;
}

export interface WsaTournamentRate {
  tournamentId: string;
  hits: number;
  shots: number;
  rate: number;
}

export interface WsaRow {
  playerId: string;
  playerName: string;
  group: WsaGroup;
  /** Unweighted average of per-tournament rates. */
  average: number;
  tournaments: number;
  shots: number;
  rank: number;
  breakdown: WsaTournamentRate[];
}

/**
 * WSA ranking (PRD 8.10). Callers filter tournaments by date range and pass
 * only entries of generic Men/Women categories. Entries without WSA shots are
 * skipped. Rank by average desc, then more tournaments, then more shots, then
 * name; rank = 1 + players with a strictly higher average.
 */
export function wsaRanking(
  entries: readonly WsaEntry[],
): Record<WsaGroup, WsaRow[]> {
  const result: Record<WsaGroup, WsaRow[]> = { men: [], women: [] };
  for (const group of ["men", "women"] as const) {
    const byPlayer = new Map<
      string,
      { name: string; perT: Map<string, WsaEntry[]> }
    >();
    for (const e of entries) {
      if (e.group !== group || e.shots === 0) continue;
      const p = byPlayer.get(e.playerId) ?? {
        name: e.playerName,
        perT: new Map(),
      };
      const list = p.perT.get(e.tournamentId) ?? [];
      list.push(e);
      p.perT.set(e.tournamentId, list);
      byPlayer.set(e.playerId, p);
    }
    const rows = [...byPlayer.entries()].map(([playerId, p]) => {
      const breakdown: WsaTournamentRate[] = [...p.perT.entries()].map(
        ([tournamentId, list]) => {
          const hits = list.reduce((a, e) => a + e.hits, 0);
          const shots = list.reduce((a, e) => a + e.shots, 0);
          return { tournamentId, hits, shots, rate: hits / shots };
        },
      );
      return {
        playerId,
        playerName: p.name,
        group,
        average: breakdown.reduce((a, b) => a + b.rate, 0) / breakdown.length,
        tournaments: breakdown.length,
        shots: breakdown.reduce((a, b) => a + b.shots, 0),
        breakdown,
      };
    });
    rows.sort(
      (a, b) =>
        b.average - a.average ||
        b.tournaments - a.tournaments ||
        b.shots - a.shots ||
        a.playerName.localeCompare(b.playerName),
    );
    result[group] = rows.map((r) => ({
      ...r,
      // 1e-9 tolerance like the old app, so equal rates summed in a different order still tie.
      rank: 1 + rows.filter((o) => o.average > r.average + 1e-9).length,
    }));
  }
  return result;
}
