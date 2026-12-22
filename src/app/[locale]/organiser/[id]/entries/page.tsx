import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { EntryRow } from "../../actions";
import { isAddParam } from "./add-param";
import { EntriesView } from "./entries-view";

/**
 * Entries of one tournament. The page loads the tournament, its categories and
 * entries once; everything after that (opening and closing the Add player
 * sheet, adding, removing) happens in the browser and writes through
 * server actions without reloading this page (issue #42). The sheet URL
 * (`?add=player&cat=<categoryId>`; the old `user` and `guest` values still open it) is kept in step for Back, reload and
 * links; a Draft or Open tournament is required, otherwise the list shows.
 */
export default async function EntriesPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/entries">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const tc = await getTranslations("Categories");
  const sp = await searchParams;

  const supabase = await createClient();
  const [{ data: tournament }, { data: categories }, { data: entries }] =
    await Promise.all([
      supabase.from("tournaments").select("status, name").eq("id", id).single(),
      supabase
        .from("categories")
        .select("id, kind, name, position")
        .eq("tournament_id", id)
        .order("position"),
      supabase
        .from("entries")
        .select(
          "id, category_id, player_id, players(display_name, country, is_child)",
        )
        .eq("tournament_id", id)
        .limit(1000),
    ]);
  const open = tournament!.status === "draft" || tournament!.status === "open";
  const cats = (categories ?? []).map((c) => ({
    id: c.id,
    label: c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
    isKids: c.kind === "kids",
  }));
  const rows: EntryRow[] = (entries ?? []).map((e) => ({
    id: e.id,
    categoryId: e.category_id,
    playerId: e.player_id ?? "",
    name: e.players?.display_name ?? "",
    country: e.players?.country ?? null,
    isChild: e.players?.is_child ?? false,
  }));

  const catParam = typeof sp.cat === "string" ? sp.cat : null;
  const addParam = isAddParam(typeof sp.add === "string" ? sp.add : null);
  const sheetCat = cats.find((c) => c.id === catParam);

  return (
    <EntriesView
      tournamentId={id}
      tournamentName={tournament!.name}
      open={open}
      categories={cats}
      entries={rows}
      initialSheet={
        open && addParam && sheetCat ? { categoryId: sheetCat.id } : null
      }
      initialCategoryId={sheetCat?.id ?? cats[0]?.id ?? null}
    />
  );
}
