import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, ChipLink, PageHeader } from "@/components/ds";
import { Link } from "@/i18n/navigation";
import { entryCounts } from "@/lib/entry-count";
import { createClient } from "@/lib/supabase/server";

const STATUSES = ["live", "open", "finished"] as const;
type Status = (typeof STATUSES)[number];

export default async function TournamentsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/tournaments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Tournaments");
  const ts = await getTranslations("Status");
  const sp = await searchParams;
  const filter = STATUSES.find((s) => s === sp.status) ?? null;
  const supabase = await createClient();
  // RLS shows anonymous visitors and shooters only tournaments that are not Draft.
  const { data } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status")
    .neq("status", "draft")
    .order("event_date", { ascending: false })
    .limit(200);
  const counts = await entryCounts(
    supabase,
    (data ?? []).map((x) => x.id),
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  // Live first, then open, then finished; newest first within each.
  const list = (data ?? [])
    .filter((x) => !filter || x.status === filter)
    .sort(
      (a, b) =>
        STATUSES.indexOf(a.status as Status) -
        STATUSES.indexOf(b.status as Status),
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader className="px-0" title={t("title")} />
      <nav
        aria-label={t("filters")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4"
      >
        <ChipLink href="/tournaments" selected={!filter}>
          {t("filterAll")}
        </ChipLink>
        {STATUSES.map((s) => (
          <ChipLink
            key={s}
            href={{ pathname: "/tournaments", query: { status: s } }}
            selected={filter === s}
          >
            {ts(s)}
          </ChipLink>
        ))}
      </nav>
      {list.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((x) => {
            const entered = counts.get(x.id) ?? 0;
            return (
              <li key={x.id}>
                <Card
                  tone={x.status === "live" ? "live" : "default"}
                  className="gap-2 px-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={x.status as "live" | "open" | "finished"}>
                      {ts(x.status as Status)}
                    </Badge>
                    <span className="text-label text-muted-foreground">
                      {date.format(new Date(x.event_date))}
                    </span>
                  </div>
                  <h2 className="text-lead font-bold">
                    <Link href={`/tournaments/${x.id}`}>{x.name}</Link>
                  </h2>
                  <p className="text-body text-muted-foreground">
                    {[x.venue, t("entriesCount", { count: entered })]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {x.status === "open" ? (
                    <Link
                      href={`/tournaments/${x.id}`}
                      className={buttonVariants({ size: "touch" })}
                    >
                      {t("signUp")}
                    </Link>
                  ) : (
                    <Link
                      href={
                        x.status === "live"
                          ? `/tournaments/${x.id}/leaderboard`
                          : `/tournaments/${x.id}`
                      }
                      className="flex h-touch items-center text-body font-semibold text-brand"
                    >
                      {x.status === "live"
                        ? t("viewLeaderboard")
                        : t("viewResults")}
                    </Link>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tournaments">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Tournaments" });
  return { title: t("title") };
}
