import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Entries per tournament, for lists. `entries` has no foreign key to
 * `tournaments`, so PostgREST cannot embed a count; this reads the
 * `tournament_id` column in pages (PostgREST returns at most 1000 rows).
 */
export async function entryCounts(
  supabase: SupabaseClient<Database>,
  tournamentIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (tournamentIds.length === 0) return counts;
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("entries")
      .select("tournament_id")
      .in("tournament_id", tournamentIds)
      .order("id")
      .range(from, from + PAGE - 1);
    for (const r of data ?? [])
      counts.set(r.tournament_id, (counts.get(r.tournament_id) ?? 0) + 1);
    if ((data ?? []).length < PAGE) break;
  }
  return counts;
}
