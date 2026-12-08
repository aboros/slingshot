import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/server";
import { addScorer, removeScorer } from "../../actions";

const OK = new Set(["scorerAdded", "scorerRemoved"]);

export default async function ScorersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/scorers">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;

  const supabase = await createClient();
  const { data: scorers } = await supabase.rpc("tournament_scorer_names", {
    p_tournament: id,
  });

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <p
          role={OK.has(result) ? "status" : "alert"}
          className={
            OK.has(result)
              ? "text-sm text-green-700 dark:text-green-400"
              : "text-sm text-destructive"
          }
        >
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("scorersHint")}</p>

      <section className="flex flex-col gap-2 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">{t("scorers")}</h2>
        {(scorers ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noScorers")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {scorers!.map((s) => (
              <li
                key={s.user_id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>{s.display_name ?? t("noProfile")}</span>
                <form action={removeScorer}>
                  {hidden}
                  <input type="hidden" name="userId" value={s.user_id} />
                  <Button type="submit" variant="outline" size="sm">
                    {t("removeScorer")}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        action={addScorer}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        {hidden}
        <h2 className="text-lg font-semibold">{t("addScorer")}</h2>
        <p className="text-sm text-muted-foreground">{t("addScorerHint")}</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t("userEmail")}</Label>
          <Input id="email" name="email" type="email" required />
        </div>
        <div>
          <Button type="submit">{t("addScorerButton")}</Button>
        </div>
      </form>
    </div>
  );
}
