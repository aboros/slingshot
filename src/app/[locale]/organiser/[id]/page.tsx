import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckRow, StepTrack } from "@/components/ds";
import { SubmitButton } from "@/components/ds/submit-button";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth";
import { loadBoardConfig, loadProgress } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  approveTournament,
  finishTournament,
  reopenTournament,
  requestApproval,
  startTournament,
  undoStartTournament,
} from "../actions";
import { OrganiserResult } from "./result";

const STEPS = ["draft", "open", "live", "finished"] as const;

export default async function ManageStatusPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const tc = await getTranslations("Categories");
  const ts = await getTranslations("Status");
  const { result } = await searchParams;
  const viewer = (await getViewer())!;

  const supabase = await createClient();
  const { data: x } = await supabase
    .from("tournaments")
    .select("status, approval_requested_at")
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

  const heading =
    x.status === "live"
      ? t("finish")
      : x.status === "finished"
        ? t("finishedHeading")
        : t("nextStep");

  return (
    <div className="flex flex-col gap-4">
      <OrganiserResult result={result} />

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <StatusBadge status={x.status} />
          <p className="text-label text-muted-foreground">
            {t("entryCount", { count: entryCount ?? 0 })}
          </p>
        </div>
        <StepTrack
          steps={STEPS.map((step) => ts(step))}
          current={STEPS.indexOf(x.status as (typeof STEPS)[number])}
        />
      </div>

      <section className="flex flex-col gap-3 rounded-lg bg-surface p-4">
        <h2 className="text-body font-bold">{heading}</h2>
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
      </section>
    </div>
  );
}
