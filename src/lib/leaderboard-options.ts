// Leaderboard display state, kept in the URL so a projector can use a
// bookmarked link (PRD 8.5).
export const COMBINED = "combined";
export const BY_CATEGORY = "categories";

export interface LbOptions {
  /** COMBINED (default), BY_CATEGORY or a category id. */
  tab: string;
  /** Null is the live view; a number is "after round N". */
  afterRound: number | null;
  /** Category filter of the combined and by-category tabs; empty means all. */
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
  const view = sp.get("view");
  const cat = sp.get("cat");
  let cats = (sp.get("cats") ?? "").split(",").filter(Boolean);
  let tab = view === BY_CATEGORY ? BY_CATEGORY : COMBINED;
  if (cat) tab = cat;
  // Links from before the tabs: one category in `cats` and no view was that
  // category's chip.
  else if (view === null && cats.length === 1) {
    tab = cats[0]!;
    cats = [];
  }
  return {
    tab,
    afterRound: sp.get("mode") === "after" ? int(sp.get("round")) : null,
    cats,
    minRounds: int(sp.get("minRounds")) ?? 0,
    wsa: sp.get("wsa") === "1",
    display: sp.get("display") === "1",
  };
}

/** Query string (without "?") holding only non-default values. */
export function toQuery(o: LbOptions): string {
  const q = new URLSearchParams();
  if (o.tab === BY_CATEGORY) q.set("view", BY_CATEGORY);
  else if (o.tab !== COMBINED) q.set("cat", o.tab);
  // Spelled out so that it is not read as an old one-category link.
  else if (o.cats.length === 1) q.set("view", COMBINED);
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
