// Statistics page display state, kept in the URL (issue #9). The highlighted
// shooters of the chart are deliberately not part of it.
export interface StatOptions {
  tab: "rounds" | "progression";
  /** "combined" or a category id; empty means the first category. */
  view: string;
}

type Params = { get(key: string): string | null };

export function parseStatOptions(sp: Params): StatOptions {
  return {
    tab: sp.get("tab") === "progression" ? "progression" : "rounds",
    view: sp.get("view") === "combined" ? "combined" : (sp.get("cat") ?? ""),
  };
}

/** Query string (without "?") holding only non-default values. */
export function toStatQuery(o: StatOptions): string {
  const q = new URLSearchParams();
  if (o.tab === "progression") q.set("tab", o.tab);
  if (o.view === "combined") q.set("view", "combined");
  else if (o.view) q.set("cat", o.view);
  return q.toString();
}
