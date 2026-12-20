import { getTranslations } from "next-intl/server";
import { ListRow } from "@/components/ds";
import { Link } from "@/i18n/navigation";
import { loadResults, podium } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";

/** Podium per category. Slow (it derives results from all shots), so the page streams it in a Suspense boundary. */
export async function Standings({
  id,
  locale,
  status,
}: {
  id: string;
  locale: string;
  status: string;
}) {
  const t = await getTranslations("Tournaments");
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  const { categories } = await loadResults(supabase, id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return categories
    .filter((c) => podium(c.rows).length > 0)
    .map((c) => (
      <section key={c.id} className="flex flex-col gap-1">
        <h2 className="text-body font-bold">
          {t(status === "live" ? "topNow" : "podium", { category: c.label })}
        </h2>
        <ol className="-mx-4 flex flex-col">
          {podium(c.rows).map((r) => (
            <li key={r.entryId}>
              <ListRow
                rank={r.rank}
                rankTone={r.rank === 1 ? "accent" : "default"}
                name={
                  r.isChild ? (
                    r.name
                  ) : (
                    <Link href={`/players/${r.playerId}`}>{r.name}</Link>
                  )
                }
                meta={r.country ? (names.of(r.country) ?? r.country) : null}
                points={r.points}
              />
            </li>
          ))}
        </ol>
      </section>
    ));
}
