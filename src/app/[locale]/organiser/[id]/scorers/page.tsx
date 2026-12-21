import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import { Field, ResultFlash, fieldControlClass } from "@/components/ds";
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
        <ResultFlash
          tone={OK.has(result) ? "success" : "error"}
          message={
            t.has(`results.${result}`)
              ? t(`results.${result}`)
              : t("results.error")
          }
        />
      )}
      <p className="text-label text-muted-foreground">{t("scorersHint")}</p>

      <section className="flex flex-col gap-3">
        <h2 className="text-lead font-bold">{t("scorers")}</h2>
        {(scorers ?? []).length === 0 ? (
          <p className="text-body text-muted-foreground">{t("noScorers")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {scorers!.map((s) => (
              <li
                key={s.user_id}
                className="flex min-h-hit items-center justify-between gap-3 rounded-lg border-[1.5px] p-4"
              >
                <span className="text-[18px] font-semibold">
                  {s.display_name ?? t("noProfile")}
                </span>
                <form action={removeScorer}>
                  {hidden}
                  <input type="hidden" name="userId" value={s.user_id} />
                  <SubmitButton variant="danger-outline" size="touch">
                    {t("removeScorer")}
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form action={addScorer} className="flex flex-col gap-3">
        {hidden}
        <h2 className="text-lead font-bold">{t("addScorer")}</h2>
        <p className="text-label text-muted-foreground">{t("addScorerHint")}</p>
        <Field label={t("userEmail")} htmlFor="email">
          <div className="flex gap-3">
            <input
              id="email"
              name="email"
              type="email"
              required
              placeholder="name@example.com"
              className={fieldControlClass}
            />
            <SubmitButton size="primary">{t("addScorerButton")}</SubmitButton>
          </div>
        </Field>
      </form>
    </div>
  );
}
