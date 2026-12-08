import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { EntryInput } from "@/rules";
import type { Shootoff } from "@/rules";
import { loadAllForfeits, loadAllShots } from "@/lib/scoring-data";

type Db = SupabaseClient<Database>;

export type ShotRow = {
  id: string;
  entry_id: string;
  round_number: number;
  position: number;
  hit: boolean;
};
export type ForfeitRow = { id: string; entry_id: string; round_number: number };
export type ShootoffRow = {
  id: string;
  category_id: string;
  base_totals: Record<string, number>;
};
export type ShootoffEntryRow = { shootoff_id: string; entry_id: string };
export type ShootoffShotRow = {
  id: string;
  shootoff_id: string;
  entry_id: string;
  round_number: number;
  position: number;
  hit: boolean;
};

/** Everything the leaderboard derives from (live rows only). Plain data, safe to pass to a client component. */
export type LiveData = {
  shots: ShotRow[];
  forfeits: ForfeitRow[];
  shootoffs: ShootoffRow[];
  shootoffEntries: ShootoffEntryRow[];
  shootoffShots: ShootoffShotRow[];
};

export async function loadLiveData(
  supabase: Db,
  tournamentId: string,
): Promise<LiveData> {
  const [shots, forfeits, so, soe, sos] = await Promise.all([
    loadAllShots(supabase, tournamentId),
    loadAllForfeits(supabase, tournamentId),
    supabase
      .from("shootoffs")
      .select("id, category_id, base_totals")
      .eq("tournament_id", tournamentId),
    supabase
      .from("shootoff_entries")
      .select("shootoff_id, entry_id")
      .eq("tournament_id", tournamentId),
    supabase
      .from("shootoff_shots")
      .select("id, shootoff_id, entry_id, round_number, position, hit")
      .eq("tournament_id", tournamentId)
      .is("voided_at", null)
      .limit(1000),
  ]);
  return {
    shots,
    forfeits,
    shootoffs: (so.data ?? []).map((s) => ({
      ...s,
      base_totals: s.base_totals as Record<string, number>,
    })),
    shootoffEntries: soe.data ?? [],
    shootoffShots: sos.data ?? [],
  };
}

export function entryInputs(
  entryIds: readonly string[],
  data: LiveData,
): EntryInput[] {
  return entryIds.map((id) => ({
    entryId: id,
    shots: data.shots
      .filter((s) => s.entry_id === id)
      .map((s) => ({
        entryId: id,
        round: s.round_number,
        position: s.position,
        hit: s.hit,
      })),
    forfeits: data.forfeits
      .filter((f) => f.entry_id === id)
      .map((f) => ({ entryId: id, round: f.round_number })),
  }));
}

export function shootoffsOf(categoryId: string, data: LiveData): Shootoff[] {
  return data.shootoffs
    .filter((s) => s.category_id === categoryId)
    .map((s) => ({
      id: s.id,
      entryIds: data.shootoffEntries
        .filter((e) => e.shootoff_id === s.id)
        .map((e) => e.entry_id),
      baseTotals: s.base_totals,
      shots: data.shootoffShots
        .filter((x) => x.shootoff_id === s.id)
        .map((x) => ({
          entryId: x.entry_id,
          round: x.round_number,
          position: x.position,
          hit: x.hit,
        })),
    }));
}
