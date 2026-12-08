// Leaderboard display state, kept in the URL so a projector can use a
// bookmarked link (PRD 8.5).
export type LeaderboardView = "tables" | "combined";

export interface LbOptions {
  view: LeaderboardView;
  /** Null is the live view; a number is "after round N". */
  afterRound: number | null;
  /** Category ids to show; empty means all. */
  cats: string[];
  minRounds: number;
  wsa: boolean;
  display: boolean;
}

type Params = { get(key: string): string | null };

const int = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function parseOptions(sp: Params): LbOptions {
  return {
    view: sp.get("view") === "combined" ? "combined" : "tables",
    afterRound: sp.get("mode") === "after" ? int(sp.get("round")) : null,
    cats: (sp.get("cats") ?? "").split(",").filter(Boolean),
    minRounds: int(sp.get("minRounds")) ?? 0,
    wsa: sp.get("wsa") === "1",
    display: sp.get("display") === "1",
  };
}

/** Query string (without "?") holding only non-default values. */
export function toQuery(o: LbOptions): string {
  const q = new URLSearchParams();
  if (o.view === "combined") q.set("view", "combined");
  if (o.afterRound !== null) {
    q.set("mode", "after");
    q.set("round", String(o.afterRound));
  }
  if (o.cats.length > 0) q.set("cats", o.cats.join(","));
  if (o.minRounds > 0) q.set("minRounds", String(o.minRounds));
  if (o.wsa) q.set("wsa", "1");
  if (o.display) q.set("display", "1");
  return q.toString();
}
