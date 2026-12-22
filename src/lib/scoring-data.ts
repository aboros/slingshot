import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeEntryStats,
  type Forfeit,
  type PointsTable,
  type RoundDef,
  type Shot,
} from "@/rules";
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
    const { data, error } = await supabase
      .from("shots")
      .select("id, entry_id, round_number, position, hit")
      .eq("tournament_id", tournamentId)
      .is("voided_at", null)
      .order("id")
      .range(from, from + PAGE - 1);
    // Never a partial list: it would show finished shooters as unfinished.
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function loadAllForfeits(supabase: Db, tournamentId: string) {
  const { data, error } = await supabase
    .from("forfeits")
    .select("id, entry_id, round_number")
    .eq("tournament_id", tournamentId)
    .is("voided_at", null);
  if (error) throw error;
  return data;
}

/** Rounds finished and points per entry, for the shooter list and the index. Derived by the rules module. */
export type EntryProgress = { rounds: number; points: number };

export async function loadProgress(
  supabase: Db,
  config: BoardConfig,
): Promise<Record<string, EntryProgress>> {
  const [shots, forfeits] = await Promise.all([
    loadAllShots(supabase, config.tournamentId),
    loadAllForfeits(supabase, config.tournamentId),
  ]);
  return progressOf(config, shots, forfeits);
}

export function progressOf(
  config: BoardConfig,
  shots: Awaited<ReturnType<typeof loadAllShots>>,
  forfeits: Awaited<ReturnType<typeof loadAllForfeits>>,
): Record<string, EntryProgress> {
  const shotsBy = new Map<string, Shot[]>();
  for (const s of shots) {
    const list = shotsBy.get(s.entry_id) ?? [];
    list.push({
      entryId: s.entry_id,
      round: s.round_number,
      position: s.position,
      hit: s.hit,
    });
    shotsBy.set(s.entry_id, list);
  }
  const forfeitsBy = new Map<string, Forfeit[]>();
  for (const f of forfeits) {
    const list = forfeitsBy.get(f.entry_id) ?? [];
    list.push({ entryId: f.entry_id, round: f.round_number });
    forfeitsBy.set(f.entry_id, list);
  }
  const out: Record<string, EntryProgress> = {};
  for (const e of config.entries) {
    const cat = config.categories.find((c) => c.id === e.categoryId);
    if (!cat) continue;
    const stats = computeEntryStats(
      {
        entryId: e.id,
        shots: shotsBy.get(e.id) ?? [],
        forfeits: forfeitsBy.get(e.id) ?? [],
      },
      cat.rounds,
      cat.points,
    );
    out[e.id] = { rounds: stats.roundsFinished, points: stats.basePoints };
  }
  return out;
}
