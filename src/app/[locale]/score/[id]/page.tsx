import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { AppBar, ChevronLeftIcon } from "@/components/ds";
import { Link, redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { accessLevel, loadBoardConfig, loadProgress } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { ScoreNav } from "../score-nav";
import { ScoringBoard } from "./scoring-board";

export default async function ScorePage({
  params,
}: PageProps<"/[locale]/score/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const t = await getTranslations("Score");
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, name, status, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!tournament) notFound();
  const level = await accessLevel(supabase, viewer, tournament);
  if (level === "none") redirect({ href: "/score", locale });

  const config = await loadBoardConfig(supabase, id, viewer.id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const live = tournament.status === "live";
  const progress = live ? await loadProgress(supabase, config) : {};

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col gap-4">
      <AppBar
        className="-mx-4 -mt-4"
        title={tournament.name}
        subtitle={t("title")}
        back={
          <Link
            href="/score"
            aria-label={t("title")}
            className="-ml-2 flex size-touch items-center justify-center"
          >
            <ChevronLeftIcon strokeWidth={2.2} />
          </Link>
        }
        trailing={<StatusBadge status={tournament.status} />}
      />
      {live ? (
        <ScoringBoard config={config} progress={progress} />
      ) : (
        <p role="alert" className="text-body font-semibold text-miss">
          {t("notLive")}
        </p>
      )}
      <ScoreNav
        tournamentId={id}
        active="scoring"
        manager={level === "manager"}
      />
    </div>
  );
}
