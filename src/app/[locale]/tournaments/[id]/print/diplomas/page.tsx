import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrintButton } from "@/components/print-button";
import { Link } from "@/i18n/navigation";
import { loadResults, podium } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";

export default async function PrintDiplomasPage({
  params,
}: PageProps<"/[locale]/tournaments/[id]/print/diplomas">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Print");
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
  const diplomas = categories.flatMap((c) =>
    podium(c.rows).map((r) => ({ ...r, category: c.label })),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/tournaments/${id}`} className="text-sm underline">
          {t("back")}
        </Link>
        <PrintButton />
      </div>
      {tn.status !== "finished" && (
        <p className="text-sm text-muted-foreground print:hidden">
          {t("notFinal")}
        </p>
      )}
      {diplomas.length === 0 && (
        <p className="text-muted-foreground">{t("noDiplomas")}</p>
      )}
      {diplomas.map((d) => (
        <section
          key={d.entryId}
          data-diploma
          className="flex min-h-[60vh] flex-col items-center justify-center gap-4 rounded-lg border-4 border-double p-10 text-center break-after-page print:min-h-[250mm] print:rounded-none"
        >
          <p className="text-lg uppercase tracking-widest">{t("diploma")}</p>
          <p className="text-5xl font-bold">{d.name}</p>
          <p className="text-2xl">{t("placed", { rank: d.rank ?? 0 })}</p>
          <p className="text-xl">{d.category}</p>
          <p className="text-xl font-medium">{tn.name}</p>
          <p className="text-muted-foreground">
            {date}
            {tn.venue ? ` · ${tn.venue}` : ""}
          </p>
        </section>
      ))}
    </div>
  );
}
