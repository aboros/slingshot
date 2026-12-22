import { setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ScorersView } from "./scorers-view";

/**
 * Scorers of one tournament. The page loads the assigned scorers once; adding
 * and removing happen in the browser, like the entries screen (issue #57). The
 * sheet URL is `?add=scorer`.
 */
export default async function ScorersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/scorers">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;

  const supabase = await createClient();
  const [{ data: tournament }, { data: scorers }] = await Promise.all([
    supabase.from("tournaments").select("name, owner_id").eq("id", id).single(),
    supabase.rpc("tournament_scorer_names", { p_tournament: id }),
  ]);

  return (
    <ScorersView
      tournamentId={id}
      tournamentName={tournament!.name}
      ownerId={tournament!.owner_id}
      scorers={(scorers ?? []).map((s) => ({
        userId: s.user_id,
        name: s.display_name,
      }))}
      initialOpen={sp.add === "scorer"}
    />
  );
}
