import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { CardLink, ClickableCard, PageHeader } from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { requireViewer } from "@/lib/auth";
import { loadBoardConfig, loadProgress } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";

export default async function ScoreIndexPage({
  params,
}: PageProps<"/[locale]/score">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const t = await getTranslations("Score");
  const supabase = await createClient();
  const { data: live } = await supabase
    .from("tournaments")
    .select("id, name, status, owner_id, event_date")
    .eq("status", "live")
    .order("event_date", { ascending: false });
  const { data: mine } = await supabase
    .from("tournament_scorers")
    .select("tournament_id")
    .eq("user_id", viewer.id);
  const assigned = new Set((mine ?? []).map((m) => m.tournament_id));
  const list = (live ?? []).filter(
    (x) => viewer.isAdmin || x.owner_id === viewer.id || assigned.has(x.id),
  );

  const cards = await Promise.all(
    list.map(async (x) => {
      const config = await loadBoardConfig(supabase, x.id, viewer.id, () => "");
      const progress = await loadProgress(supabase, config);
      const finished = config.entries.filter((e) => {
        const cat = config.categories.find((c) => c.id === e.categoryId);
        return (
          !!cat &&
          cat.rounds.length > 0 &&
          (progress[e.id]?.rounds ?? 0) >= cat.rounds.length
        );
      }).length;
      return { ...x, shooters: config.entries.length, finished };
    }),
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="px-0"
        title={t("title")}
        subtitle={t("subtitle")}
      />
      {cards.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {cards.map((x) => (
            <li key={x.id}>
              <ClickableCard tone="live" className="gap-3 px-4">
                <StatusBadge status={x.status} />
                <h2 className="text-lead font-bold">
                  <CardLink href={`/score/${x.id}`}>{x.name}</CardLink>
                </h2>
                <p className="text-label text-muted-foreground">
                  {t("indexMeta", { n: x.shooters, done: x.finished })}
                </p>
                <span
                  aria-hidden="true"
                  className={buttonVariants({ size: "primary" })}
                >
                  {t("start")}
                </span>
              </ClickableCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
