import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  entryInputs,
  loadLiveData,
  shootoffsOf,
  type LiveData,
} from "@/lib/leaderboard-data";
import { loadBoardConfig, type BoardConfig } from "@/lib/scoring-data";
import { categoryLeaderboard, type RankedEntry } from "@/rules";

type Db = SupabaseClient<Database>;

export type ResultRow = RankedEntry & {
  name: string;
  country: string | null;
  playerId: string;
  isChild: boolean;
};

export type CategoryResults = {
  id: string;
  label: string;
  totalRounds: number;
  rows: ResultRow[];
};

/** Final (live view) results of every category of a tournament, ranked by the rules module. */
export async function loadResults(
  supabase: Db,
  tournamentId: string,
  labelOf: (c: { kind: string | null; name: string | null }) => string,
): Promise<{
  config: BoardConfig;
  data: LiveData;
  categories: CategoryResults[];
}> {
  const config = await loadBoardConfig(supabase, tournamentId, "", labelOf);
  const data = await loadLiveData(supabase, tournamentId);
  const categories = config.categories
    .filter((c) => c.rounds.length > 0)
    .map((c) => {
      const entries = config.entries.filter((e) => e.categoryId === c.id);
      const lb = categoryLeaderboard(
        entryInputs(
          entries.map((e) => e.id),
          data,
        ),
        c.rounds,
        c.points,
        shootoffsOf(c.id, data),
      );
      return {
        id: c.id,
        label: c.label,
        totalRounds: lb.totalRounds,
        rows: lb.rows.map((r) => {
          const e = entries.find((x) => x.id === r.entryId)!;
          return {
            ...r,
            name: e.name,
            country: e.country,
            playerId: e.playerId,
            isChild: e.isChild,
          };
        }),
      };
    });
  return { config, data, categories };
}

/** Entries on the podium: rank 1 to 3, ties sharing a rank all included, and at least one shot recorded. */
export function podium<T extends { rank: number | null; shots: number }>(
  rows: readonly T[],
): T[] {
  return rows.filter((r) => r.rank !== null && r.rank <= 3 && r.shots > 0);
}
