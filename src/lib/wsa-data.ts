import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { wsaCounts, type RoundDef, type WsaEntry } from "@/rules";

type Db = SupabaseClient<Database>;

export type WsaSource = {
  entries: WsaEntry[];
  tournaments: Record<string, { name: string; date: string }>;
  /** player id -> may have a public shooter page (adults only). */
  linkable: Set<string>;
};

/**
 * WSA inputs (PRD 8.10): Finished tournaments in the date range, generic Men
 * and Women categories only, WSA-flagged rounds only. Counting is done by the
 * rules module; shots are read per tournament in pages of 1000.
 */
export async function loadWsaSource(
  supabase: Db,
  from: string,
  to: string,
): Promise<WsaSource> {
  const out: WsaSource = { entries: [], tournaments: {}, linkable: new Set() };
  let tq = supabase
    .from("tournaments")
    .select("id, name, event_date")
    .eq("status", "finished");
  if (from) tq = tq.gte("event_date", from);
  if (to) tq = tq.lte("event_date", to);
  const { data: tournaments } = await tq.order("event_date").limit(500);

  for (const t of tournaments ?? []) {
    const { data: cats } = await supabase
      .from("categories")
      .select("id, kind")
      .eq("tournament_id", t.id)
      .in("kind", ["men", "women"]);
    if (!cats || cats.length === 0) continue;
    const { data: rounds } = await supabase
      .from("rounds")
      .select("category_id, round_number, target_line, multiplier, is_wsa")
      .in(
        "category_id",
        cats.map((c) => c.id),
      );
    const wsaRounds = (rounds ?? []).filter((r) => r.is_wsa);
    if (wsaRounds.length === 0) continue;
    const roundNumbers = [...new Set(wsaRounds.map((r) => r.round_number))];

    const { data: entries } = await supabase
      .from("entries")
      .select("id, category_id, player_id, players(display_name, is_child)")
      .eq("tournament_id", t.id)
      .in(
        "category_id",
        cats.map((c) => c.id),
      )
      .limit(1000);
    const shots: {
      entry_id: string;
      round_number: number;
      position: number;
      hit: boolean;
    }[] = [];
    for (let from_ = 0; ; from_ += 1000) {
      const { data } = await supabase
        .from("shots")
        .select("entry_id, round_number, position, hit")
        .eq("tournament_id", t.id)
        .in("round_number", roundNumbers)
        .is("voided_at", null)
        .order("id")
        .range(from_, from_ + 999);
      shots.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    const { data: forfeits } = await supabase
      .from("forfeits")
      .select("entry_id, round_number")
      .eq("tournament_id", t.id)
      .is("voided_at", null);

    out.tournaments[t.id] = { name: t.name, date: t.event_date };
    for (const e of entries ?? []) {
      const cat = cats.find((c) => c.id === e.category_id)!;
      const defs: RoundDef[] = (rounds ?? [])
        .filter((r) => r.category_id === e.category_id)
        .map((r) => ({
          number: r.round_number,
          targetLine: r.target_line,
          multiplier: r.multiplier as 1 | 2 | 3,
          isWsa: r.is_wsa,
        }));
      const c = wsaCounts(
        defs,
        shots
          .filter((s) => s.entry_id === e.id)
          .map((s) => ({
            entryId: e.id,
            round: s.round_number,
            position: s.position,
            hit: s.hit,
          })),
        (forfeits ?? [])
          .filter((f) => f.entry_id === e.id)
          .map((f) => ({ entryId: e.id, round: f.round_number })),
      );
      out.entries.push({
        playerId: e.player_id,
        playerName: e.players?.display_name ?? "",
        tournamentId: t.id,
        group: cat.kind as "men" | "women",
        ...c,
      });
      if (e.players && !e.players.is_child) out.linkable.add(e.player_id);
    }
  }
  return out;
}
