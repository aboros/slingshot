import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  ChipLink,
  Field,
  fieldControlClass,
  ListRow,
  PageHeader,
} from "@/components/ds";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadWsaSource } from "@/lib/wsa-data";
import { wsaRanking } from "@/rules";

const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function WsaPage({
  params,
  searchParams,
}: PageProps<"/[locale]/wsa">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Wsa");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const year = new Date().getFullYear();
  // Default: the current calendar year. An explicit empty value means "no limit".
  const from =
    "from" in sp ? (isDate(sp.from) ? sp.from : "") : `${year}-01-01`;
  const to = "to" in sp ? (isDate(sp.to) ? sp.to : "") : `${year}-12-31`;

  const supabase = await createClient();
  const source = await loadWsaSource(supabase, from, to);
  const ranking = wsaRanking(source.entries);
  const pct = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const range = (y: number) => `/wsa?from=${y}-01-01&to=${y}-12-31`;

  const cat = sp.cat === "women" ? "women" : "men";
  const keep: Record<string, string> = {};
  if ("from" in sp) keep.from = from;
  if ("to" in sp) keep.to = to;
  const rows = ranking[cat];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader className="px-0" title={t("title")} subtitle={t("hint")} />
      <nav
        aria-label={t("categories")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4"
      >
        {(["men", "women"] as const).map((g) => (
          <ChipLink
            key={g}
            href={{ pathname: "/wsa", query: { ...keep, cat: g } }}
            selected={cat === g}
          >
            {tc(g)}
          </ChipLink>
        ))}
      </nav>

      <Accordion
        title={t("period")}
        subtitle={from || to ? `${from || "…"} – ${to || "…"}` : t("allTime")}
      >
        <form method="get" className="flex flex-col gap-3">
          <input type="hidden" name="cat" value={cat} />
          <div className="flex gap-3">
            <Field label={t("from")} htmlFor="from" className="flex-1">
              <input
                id="from"
                name="from"
                type="date"
                defaultValue={from}
                className={fieldControlClass}
              />
            </Field>
            <Field label={t("to")} htmlFor="to" className="flex-1">
              <input
                id="to"
                name="to"
                type="date"
                defaultValue={to}
                className={fieldControlClass}
              />
            </Field>
          </div>
          <Button type="submit" size="primary">
            {t("apply")}
          </Button>
          <nav className="flex flex-wrap gap-2" aria-label={t("shortcuts")}>
            <ChipLink href={`${range(year)}&cat=${cat}`}>
              {t("thisYear")}
            </ChipLink>
            <ChipLink href={`${range(year - 1)}&cat=${cat}`}>
              {t("lastYear")}
            </ChipLink>
            <ChipLink href={`/wsa?from=&to=&cat=${cat}`}>
              {t("allTime")}
            </ChipLink>
          </nav>
        </form>
      </Accordion>

      <section className="flex flex-col">
        <h2 className="sr-only">{tc(cat)}</h2>
        {rows.length === 0 ? (
          <p className="text-body text-muted-foreground">{t("empty")}</p>
        ) : (
          <ol className="-mx-4 flex flex-col">
            {rows.map((r) => (
              <li key={r.playerId} className="border-b">
                <ListRow
                  className="border-b-0"
                  rank={r.rank}
                  rankTone={r.rank === 1 ? "accent" : "default"}
                  name={
                    source.linkable.has(r.playerId) ? (
                      <Link href={`/players/${r.playerId}`}>
                        {r.playerName}
                      </Link>
                    ) : (
                      r.playerName
                    )
                  }
                  meta={`${t("tournamentsN", { count: r.tournaments })} · ${t("shotsN", { count: r.shots })}`}
                  points={
                    <span className="text-[20px]">{pct.format(r.average)}</span>
                  }
                />
                <details className="px-4 pb-3 text-label text-muted-foreground">
                  <summary className="flex min-h-touch cursor-pointer items-center">
                    {t("breakdown")}
                  </summary>
                  <ul className="flex flex-col gap-1">
                    {r.breakdown.map((b) => (
                      <li key={b.tournamentId}>
                        <Link
                          href={`/tournaments/${b.tournamentId}`}
                          className="font-medium text-foreground underline"
                        >
                          {source.tournaments[b.tournamentId]?.name}
                        </Link>{" "}
                        (
                        {fmt.format(
                          new Date(source.tournaments[b.tournamentId]?.date),
                        )}
                        ): {b.hits}/{b.shots} · {pct.format(b.rate)}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/wsa">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Wsa" });
  return { title: t("title") };
}
