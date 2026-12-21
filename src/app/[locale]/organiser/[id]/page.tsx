import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { loadBoardConfig, loadProgress } from "@/lib/scoring-data";
import {
  Accordion,
  CheckRow,
  Field,
  ResultFlash,
  fieldControlClass,
} from "@/components/ds";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  approveTournament,
  deleteTournament,
  duplicateTournament,
  finishTournament,
  reopenTournament,
  requestApproval,
  startTournament,
  undoStartTournament,
  updateTournament,
} from "../actions";

const OK = new Set([
  "created",
  "saved",
  "requested",
  "withdrawn",
  "approved",
  "started",
  "finished",
  "reopened",
  "startUndone",
  "duplicated",
]);

export default async function ManageOverviewPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const viewer = (await getViewer())!;

  const supabase = await createClient();
  const { data: x } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status, approval_requested_at")
    .eq("id", id)
    .maybeSingle();
  if (!x) notFound();
  const { count: entryCount } = await supabase
    .from("entries")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", id);

  // Live only: how many shooters have finished every round (shown before Finish).
  let shooters: { done: number; total: number } | null = null;
  if (x.status === "live") {
    const config = await loadBoardConfig(supabase, id, viewer.id, (c) =>
      c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
    );
    const progress = await loadProgress(supabase, config);
    const roundsOf = new Map(
      config.categories.map((c) => [c.id, c.rounds.length]),
    );
    shooters = {
      total: config.entries.length,
      done: config.entries.filter(
        (e) =>
          (progress[e.id]?.rounds ?? 0) >= (roundsOf.get(e.categoryId) ?? 0),
      ).length,
    };
  }

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const confirm = (key: string) => (
    <CheckRow name="confirm" required label={t(key)} />
  );
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));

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

      <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
        <h2 className="text-body font-bold">{t("lifecycle")}</h2>
        {x.status === "draft" && (
          <>
            <p className="text-label text-muted-foreground">
              {x.approval_requested_at
                ? t("waitingApproval", { date: when(x.approval_requested_at) })
                : t("draftHint")}
            </p>
            {!x.approval_requested_at ? (
              <form action={requestApproval}>
                {hidden}
                <SubmitButton size="primary" className="w-full">
                  {t("requestApproval")}
                </SubmitButton>
              </form>
            ) : (
              <form action={requestApproval}>
                {hidden}
                <input type="hidden" name="withdraw" value="1" />
                <SubmitButton variant="outline" size="touch" className="w-full">
                  {t("withdrawRequest")}
                </SubmitButton>
              </form>
            )}
            {viewer.isAdmin && (
              <form action={approveTournament}>
                {hidden}
                <SubmitButton size="primary" className="w-full">
                  {t("approve")}
                </SubmitButton>
              </form>
            )}
          </>
        )}
        {x.status === "open" && (
          <form action={startTournament} className="flex flex-col gap-3">
            {hidden}
            <p className="text-label text-muted-foreground">{t("openHint")}</p>
            {confirm("startConfirm")}
            <SubmitButton size="primary">{t("start")}</SubmitButton>
          </form>
        )}
        {x.status === "live" && (
          <div className="flex flex-col gap-3">
            <p className="text-label text-muted-foreground">{t("liveHint")}</p>
            <form action={finishTournament} className="flex flex-col gap-3">
              {hidden}
              {shooters && shooters.total > 0 && (
                <p className="text-label font-semibold">
                  {t("finishProgress", shooters)}
                </p>
              )}
              {confirm("finishConfirm")}
              <SubmitButton size="primary">{t("finish")}</SubmitButton>
            </form>
            {viewer.isAdmin && (
              <form
                action={undoStartTournament}
                className="flex flex-col gap-3"
              >
                {hidden}
                <p className="text-label text-muted-foreground">
                  {t("undoStartHint")}
                </p>
                {confirm("undoStartConfirm")}
                <SubmitButton variant="outline" size="touch">
                  {t("undoStart")}
                </SubmitButton>
              </form>
            )}
          </div>
        )}
        {x.status === "finished" && (
          <div className="flex flex-col gap-3">
            <p className="text-label text-muted-foreground">
              {t("finishedHint")}
            </p>
            <Link
              href={`/tournaments/${id}/leaderboard`}
              className={cn(buttonVariants({ size: "primary" }))}
            >
              {t("viewResults")}
            </Link>
            {viewer.isAdmin && (
              <p className="text-label text-muted-foreground">
                {t("reopenHint")}
              </p>
            )}
            {viewer.isAdmin && (
              <form action={reopenTournament}>
                {hidden}
                <SubmitButton variant="outline" size="touch" className="w-full">
                  {t("reopen")}
                </SubmitButton>
              </form>
            )}
          </div>
        )}
        <p className="text-label text-muted-foreground">
          {t("entryCount", { count: entryCount ?? 0 })}
        </p>
      </section>

      <Accordion title={t("details")}>
        <form action={updateTournament} className="flex flex-col gap-4 pt-1">
          {hidden}
          <Field label={t("name")} htmlFor="name">
            <input
              id="name"
              name="name"
              defaultValue={x.name}
              required
              maxLength={200}
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("date")} htmlFor="date">
            <input
              id="date"
              name="date"
              type="date"
              defaultValue={x.event_date}
              required
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("venue")} htmlFor="venue">
            <input
              id="venue"
              name="venue"
              defaultValue={x.venue ?? ""}
              maxLength={200}
              className={fieldControlClass}
            />
          </Field>
          <SubmitButton size="primary">{t("save")}</SubmitButton>
        </form>
      </Accordion>

      <Accordion title={t("duplicate")} subtitle={t("duplicateHint")}>
        <form action={duplicateTournament} className="flex flex-col gap-4 pt-1">
          {hidden}
          <Field label={t("name")} htmlFor="dname">
            <input
              id="dname"
              name="name"
              defaultValue={`${x.name} (${t("copy")})`}
              required
              maxLength={200}
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("date")} htmlFor="ddate">
            <input
              id="ddate"
              name="date"
              type="date"
              defaultValue={x.event_date}
              required
              className={fieldControlClass}
            />
          </Field>
          <input type="hidden" name="venue" value="" />
          <SubmitButton variant="outline" size="touch">
            {t("duplicateButton")}
          </SubmitButton>
        </form>
      </Accordion>

      {x.status === "draft" && (
        <form
          action={deleteTournament}
          className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-miss p-4"
        >
          {hidden}
          <h2 className="text-body font-bold">{t("delete")}</h2>
          {confirm("deleteConfirm")}
          <SubmitButton variant="danger-outline" size="touch">
            {t("deleteButton")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
