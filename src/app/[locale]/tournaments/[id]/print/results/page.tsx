import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrintButton } from "@/components/print-button";
import { Link } from "@/i18n/navigation";
import { loadResults } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";

export default async function PrintResultsPage({
  params,
}: PageProps<"/[locale]/tournaments/[id]/print/results">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Print");
  const tl = await getTranslations("Leaderboard");
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  const { data: tn } = await supabase
    .from("tournaments")
    .select("name, event_date, venue, status")
    .eq("id", id)
    .maybeSingle();
  if (!tn || tn.status === "draft") notFound();
  const { categories } = await loadResults(supabase, id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
    new Date(tn.event_date),
  );
  const countries = new Intl.DisplayNames([locale], { type: "region" });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/tournaments/${id}`} className="text-sm underline">
          {t("back")}
        </Link>
        <PrintButton />
      </div>
      <header>
        <h1 className="text-2xl font-semibold">{tn.name}</h1>
        <p className="text-muted-foreground">
          {t("resultsTitle")} · {date}
          {tn.venue ? ` · ${tn.venue}` : ""}
        </p>
      </header>
      {tn.status !== "finished" && (
        <p className="text-sm text-muted-foreground">{t("notFinal")}</p>
      )}
      {categories.map((c) => (
        <section key={c.id} className="break-inside-avoid">
          <h2 className="mb-1 text-lg font-semibold">{c.label}</h2>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1 pr-2">{tl("rank")}</th>
                <th className="py-1 pr-2">{tl("name")}</th>
                <th className="py-1 pr-2 text-right">{tl("points")}</th>
                <th className="py-1 pr-2 text-right">{tl("rounds")}</th>
                <th className="py-1 pr-2 text-right">{tl("hitsShots")}</th>
                <th className="py-1 text-right">{tl("hitRate")}</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.entryId} className="border-b">
                  <td className="py-1 pr-2">{r.rank ?? "–"}</td>
                  <td className="py-1 pr-2">
                    {r.name}
                    {r.country && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {countries.of(r.country) ?? r.country}
                      </span>
                    )}
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">
                    {r.points}
                    {r.shootoffPoints > 0 && ` (+${r.shootoffPoints})`}
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">
                    {r.roundsFinished}/{c.totalRounds}
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">
                    {r.hits}/{r.shots}
                  </td>
                  <td className="py-1 text-right tabular-nums">
                    {r.hitRate === null
                      ? "–"
                      : `${Math.round(r.hitRate * 100)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
