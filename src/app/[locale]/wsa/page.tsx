import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-lg border p-3"
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="from">{t("from")}</Label>
          <Input id="from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="to">{t("to")}</Label>
          <Input id="to" name="to" type="date" defaultValue={to} />
        </div>
        <Button type="submit">{t("apply")}</Button>
        <nav className="flex gap-3 text-sm" aria-label={t("shortcuts")}>
          <Link href={range(year)} className="underline">
            {t("thisYear")}
          </Link>
          <Link href={range(year - 1)} className="underline">
            {t("lastYear")}
          </Link>
          <Link href="/wsa?from=&to=" className="underline">
            {t("allTime")}
          </Link>
        </nav>
      </form>

      {(["men", "women"] as const).map((g) => (
        <section key={g} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{tc(g)}</h2>
          {ranking[g].length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left">
                <thead className="bg-muted/50 text-sm">
                  <tr>
                    <th className="p-2">{t("rank")}</th>
                    <th className="p-2">{t("name")}</th>
                    <th className="p-2 text-right">{t("average")}</th>
                    <th className="p-2 text-right">{t("tournaments")}</th>
                    <th className="p-2 text-right">{t("shots")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking[g].map((r) => (
                    <tr key={r.playerId} className="border-t align-top">
                      <td className="p-2 font-medium">{r.rank}</td>
                      <td className="p-2">
                        {source.linkable.has(r.playerId) ? (
                          <Link
                            href={`/players/${r.playerId}`}
                            className="underline"
                          >
                            {r.playerName}
                          </Link>
                        ) : (
                          r.playerName
                        )}
                        <details className="mt-1 text-sm text-muted-foreground">
                          <summary className="cursor-pointer">
                            {t("breakdown")}
                          </summary>
                          <ul className="mt-1 flex flex-col gap-0.5">
                            {r.breakdown.map((b) => (
                              <li key={b.tournamentId}>
                                <Link
                                  href={`/tournaments/${b.tournamentId}`}
                                  className="underline"
                                >
                                  {source.tournaments[b.tournamentId]?.name}
                                </Link>{" "}
                                (
                                {fmt.format(
                                  new Date(
                                    source.tournaments[b.tournamentId]?.date,
                                  ),
                                )}
                                ): {b.hits}/{b.shots} · {pct.format(b.rate)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </td>
                      <td className="p-2 text-right font-semibold tabular-nums">
                        {pct.format(r.average)}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {r.tournaments}
                      </td>
                      <td className="p-2 text-right tabular-nums">{r.shots}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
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
