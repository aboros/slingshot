import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link, redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { accessLevel, loadBoardConfig } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{tournament.name}</h1>
        <StatusBadge status={tournament.status} />
      </div>
      {tournament.status !== "live" ? (
        <p role="alert" className="text-sm text-destructive">
          {t("notLive")}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/score/${id}/shootoff`}
              className={buttonVariants({ variant: "outline" })}
            >
              {t("shootoffLink")}
            </Link>
            {level === "manager" && (
              <Link
                href={`/organiser/${id}/shots`}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("correctionsLink")}
              </Link>
            )}
          </div>
          <ScoringBoard config={config} />
        </>
      )}
    </div>
  );
}
