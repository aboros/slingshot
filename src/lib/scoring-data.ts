import type { SupabaseClient } from "@supabase/supabase-js";
import type { PointsTable, RoundDef } from "@/rules";
import type { Database } from "@/lib/supabase/database.types";

/** Serializable setup of a tournament for the scoring, shoot-off and correction screens. */
export type BoardConfig = {
  tournamentId: string;
  userId: string;
  categories: {
    id: string;
    label: string;
    rounds: RoundDef[];
    points: PointsTable;
  }[];
  entries: {
    id: string;
    categoryId: string;
    name: string;
    country: string | null;
    playerId: string;
    /** Children have no public shooter page. */
    isChild: boolean;
  }[];
};

type Db = SupabaseClient<Database>;

export type AccessLevel = "none" | "scorer" | "manager";

/** The viewer's role in a tournament, for choosing which screens to show. RLS stays the real enforcement. */
export async function accessLevel(
  supabase: Db,
  viewer: { id: string; isAdmin: boolean },
  tournament: { id: string; owner_id: string },
): Promise<AccessLevel> {
  if (viewer.isAdmin || tournament.owner_id === viewer.id) return "manager";
  const { data } = await supabase
    .from("tournament_scorers")
    .select("user_id")
    .eq("tournament_id", tournament.id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  return data ? "scorer" : "none";
}

export async function loadBoardConfig(
  supabase: Db,
  tournamentId: string,
  userId: string,
  labelOf: (c: { kind: string | null; name: string | null }) => string,
): Promise<BoardConfig> {
  const { data: cats } = await supabase
    .from("categories")
    .select("id, kind, name, position")
    .eq("tournament_id", tournamentId)
    .order("position");
  const ids = (cats ?? []).map((c) => c.id);
  const { data: rounds } = await supabase
    .from("rounds")
    .select("category_id, round_number, target_line, multiplier, is_wsa")
    .in("category_id", ids);
  const { data: points } = await supabase
    .from("category_points")
    .select("category_id, target_type, points")
    .in("category_id", ids);
  const { data: entries } = await supabase
    .from("entries")
    .select(
      "id, category_id, player_id, players(display_name, country, is_child)",
    )
    .eq("tournament_id", tournamentId)
    .limit(1000);

  return {
    tournamentId,
    userId,
    categories: (cats ?? []).map((c) => ({
      id: c.id,
      label: labelOf(c),
      rounds: (rounds ?? [])
        .filter((r) => r.category_id === c.id)
        .sort((a, b) => a.round_number - b.round_number)
        .map((r) => ({
          number: r.round_number,
          targetLine: r.target_line,
          multiplier: r.multiplier as 1 | 2 | 3,
          isWsa: r.is_wsa,
        })),
      points: Object.fromEntries(
        (points ?? [])
          .filter((p) => p.category_id === c.id)
          .map((p) => [p.target_type, p.points]),
      ),
    })),
    entries: (entries ?? [])
      .map((e) => ({
        id: e.id,
        categoryId: e.category_id,
        name: e.players?.display_name ?? "",
        country: e.players?.country ?? null,
        playerId: e.player_id,
        isChild: e.players?.is_child ?? false,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const PAGE = 1000;

/** Reads every live shot of a tournament (PostgREST returns at most 1000 rows per request). */
export async function loadAllShots(supabase: Db, tournamentId: string) {
  const out: {
    id: string;
    entry_id: string;
    round_number: number;
    position: number;
    hit: boolean;
  }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("shots")
      .select("id, entry_id, round_number, position, hit")
      .eq("tournament_id", tournamentId)
      .is("voided_at", null)
      .order("id")
      .range(from, from + PAGE - 1);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function loadAllForfeits(supabase: Db, tournamentId: string) {
  const { data } = await supabase
    .from("forfeits")
    .select("id, entry_id, round_number")
    .eq("tournament_id", tournamentId)
    .is("voided_at", null);
  return data ?? [];
}
