import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function TournamentsPage({
  params,
}: PageProps<"/[locale]/tournaments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Tournaments");
  const supabase = await createClient();
  // RLS shows anonymous visitors and shooters only tournaments that are not Draft.
  const { data } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status")
    .neq("status", "draft")
    .order("event_date", { ascending: false })
    .limit(200);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {(data ?? []).length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data!.map((x) => (
            <li key={x.id}>
              <Link
                href={`/tournaments/${x.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted"
              >
                <span>
                  <span className="font-medium">{x.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {date.format(new Date(x.event_date))}
                    {x.venue ? ` · ${x.venue}` : ""}
                  </span>
                </span>
                <StatusBadge status={x.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
