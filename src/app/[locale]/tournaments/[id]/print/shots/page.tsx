import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrintButton } from "@/components/print-button";
import { Link } from "@/i18n/navigation";
import { loadResults } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";
import { targetLabel } from "@/lib/targets";

export default async function PrintShotsPage({
  params,
}: PageProps<"/[locale]/tournaments/[id]/print/shots">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Print");
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  const { data: tn } = await supabase
    .from("tournaments")
    .select("name, event_date, status")
    .eq("id", id)
    .maybeSingle();
  if (!tn || tn.status === "draft") notFound();
  const { config, data, categories } = await loadResults(supabase, id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );

  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/tournaments/${id}`} className="underline">
          {t("back")}
        </Link>
        <PrintButton />
      </div>
      <h1 className="text-2xl font-semibold">
        {tn.name} · {t("shotsTitle")}
      </h1>
      {categories.map((c) => {
        const cat = config.categories.find((x) => x.id === c.id)!;
        return (
          <section key={c.id} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{c.label}</h2>
            {c.rows.map((r) => (
              <div key={r.entryId} className="break-inside-avoid border-b pb-2">
                <p className="font-medium">
                  {r.rank ?? "–"}. {r.name} · {r.points}
                </p>
                <ul className="flex flex-col gap-0.5">
                  {cat.rounds.map((rd) => {
                    const forfeited = data.forfeits.some(
                      (f) =>
                        f.entry_id === r.entryId &&
                        f.round_number === rd.number,
                    );
                    const shots = data.shots.filter(
                      (s) =>
                        s.entry_id === r.entryId &&
                        s.round_number === rd.number,
                    );
                    return (
                      <li key={rd.number}>
                        <span className="text-muted-foreground">
                          {t("round", { n: rd.number })}
                          {rd.multiplier > 1 ? ` ×${rd.multiplier}` : ""}:
                        </span>{" "}
                        {forfeited
                          ? t("forfeited")
                          : rd.targetLine
                              .map((target, i) => {
                                const s = shots.find(
                                  (x) => x.position === i + 1,
                                );
                                return `${targetLabel(target)} ${s ? (s.hit ? "✓" : "✗") : "·"}`;
                              })
                              .join("  ")}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
