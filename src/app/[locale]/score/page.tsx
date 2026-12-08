import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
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

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {list.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4"
            >
              <div className="flex items-center gap-2">
                <span className="font-medium">{x.name}</span>
                <StatusBadge status={x.status} />
              </div>
              <Link
                href={`/score/${x.id}`}
                className={buttonVariants({ size: "lg" })}
              >
                {t("open")}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
