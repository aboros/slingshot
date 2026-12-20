import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChipLink } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { requireViewer } from "@/lib/auth";
import { loadBoardConfig } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { targetLabel } from "@/lib/targets";
import { computeEntryStats, isRoundFinished } from "@/rules";
import { ScoreNav } from "../../../score/score-nav";
import { addForfeit, correctShot, voidForfeit, voidShot } from "../../actions";

const OK = new Set([
  "shotCorrected",
  "shotVoided",
  "forfeitAdded",
  "forfeitVoided",
]);

export default async function ShotsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/shots">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const t = await getTranslations("Corrections");
  const to = await getTranslations("Organiser");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const entryId = typeof sp.entry === "string" ? sp.entry : null;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status")
    .eq("id", id)
    .maybeSingle();
  const config = await loadBoardConfig(supabase, id, viewer.id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const entry = config.entries.find((e) => e.id === entryId) ?? null;
  const category = entry
    ? config.categories.find((c) => c.id === entry.categoryId)
    : undefined;

  const [{ data: shots }, { data: forfeits }] = entry
    ? await Promise.all([
        supabase
          .from("shots")
          .select("id, round_number, position, hit")
          .eq("entry_id", entry.id)
          .is("voided_at", null)
          .limit(1000),
        supabase
          .from("forfeits")
          .select("id, round_number")
          .eq("entry_id", entry.id)
          .is("voided_at", null),
      ])
    : [{ data: [] }, { data: [] }];

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="entry" value={entry?.id ?? ""} />
    </>
  );
  const live = tournament?.status === "live";

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col gap-5">
      <p className="text-label text-muted-foreground">{t("hint")}</p>
      {!live && (
        <p role="alert" className="text-body font-semibold text-miss">
          {t("notLive")}
        </p>
      )}
      {result && (
        <p
          role={OK.has(result) ? "status" : "alert"}
          className={
            OK.has(result)
              ? "rounded-lg bg-hit-soft p-3 text-label font-semibold text-hit-text"
              : "rounded-lg bg-miss-soft p-3 text-label font-semibold text-miss"
          }
        >
          {to.has(`results.${result}`)
            ? to(`results.${result}`)
            : to("results.error")}
        </p>
      )}

      <section className="flex flex-col gap-3 rounded-lg border-[1.5px] p-4">
        <h2 className="text-lead font-bold">{t("pickShooter")}</h2>
        <ul className="flex flex-wrap gap-2">
          {config.entries.map((e) => (
            <li key={e.id}>
              <ChipLink
                href={{
                  pathname: `/organiser/${id}/shots`,
                  query: { entry: e.id },
                }}
                selected={e.id === entry?.id}
              >
                {e.name}
              </ChipLink>
            </li>
          ))}
        </ul>
      </section>

      {entry && category && (
        <section className="flex flex-col gap-4 rounded-lg border-[1.5px] p-4">
          <h2 className="text-lead font-bold">
            {entry.name} · {category.label}
          </h2>
          {category.rounds.map((r) => {
            const rs = (shots ?? []).filter((s) => s.round_number === r.number);
            const fo = (forfeits ?? []).find(
              (f) => f.round_number === r.number,
            );
            const stats = computeEntryStats(
              {
                entryId: entry.id,
                shots: rs.map((s) => ({
                  entryId: entry.id,
                  round: s.round_number,
                  position: s.position,
                  hit: s.hit,
                })),
                forfeits: [],
              },
              [r],
              category.points,
            );
            return (
              <div key={r.number} className="flex flex-col gap-2">
                <h3 className="text-body font-semibold">
                  {t("round", { n: r.number })}
                  {r.multiplier > 1 && ` (×${r.multiplier})`} ·{" "}
                  {fo
                    ? t("forfeited")
                    : isRoundFinished(
                          r,
                          rs.map((s) => ({
                            entryId: entry.id,
                            round: s.round_number,
                            position: s.position,
                            hit: s.hit,
                          })),
                          [],
                        )
                      ? t("pointsN", { n: stats.points })
                      : t("unfinished")}
                </h3>
                <ul className="flex flex-col gap-2">
                  {r.targetLine.map((target, p) => {
                    const s = rs.find((x) => x.position === p + 1);
                    return (
                      <li
                        key={p}
                        className="flex flex-wrap items-center justify-between gap-2 text-body"
                      >
                        <span>
                          {p + 1}. {targetLabel(target)} —{" "}
                          {s ? (s.hit ? t("hit") : t("miss")) : t("empty")}
                        </span>
                        {s && live && (
                          <span className="flex gap-2">
                            <form action={correctShot}>
                              {hidden}
                              <input type="hidden" name="shot" value={s.id} />
                              <input
                                type="hidden"
                                name="hit"
                                value={String(!s.hit)}
                              />
                              <Button
                                type="submit"
                                variant="outline"
                                size="touch"
                              >
                                {s.hit ? t("setMiss") : t("setHit")}
                              </Button>
                            </form>
                            <form action={voidShot}>
                              {hidden}
                              <input type="hidden" name="shot" value={s.id} />
                              <Button
                                type="submit"
                                variant="outline"
                                size="touch"
                              >
                                {t("clear")}
                              </Button>
                            </form>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {live && fo && (
                  <form action={voidForfeit}>
                    {hidden}
                    <input type="hidden" name="forfeit" value={fo.id} />
                    <Button type="submit" variant="outline" size="touch">
                      {t("undoForfeit")}
                    </Button>
                  </form>
                )}
                {live && !fo && rs.length === 0 && (
                  <form action={addForfeit}>
                    {hidden}
                    <input type="hidden" name="round" value={r.number} />
                    <Button type="submit" variant="outline" size="touch">
                      {t("forfeit")}
                    </Button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
      )}
      <ScoreNav tournamentId={id} active="corrections" manager />
    </div>
  );
}
