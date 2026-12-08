import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { createTournament } from "./actions";

export default async function OrganiserPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  if (!viewer.isOrganiser && !viewer.isAdmin) redirect({ href: "/", locale });
  const t = await getTranslations("Organiser");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  const supabase = await createClient();
  const base = supabase
    .from("tournaments")
    .select("id, name, event_date, status, owner_id, approval_requested_at");
  // Organisers see their own (RLS hides other Drafts); admins see everything.
  const { data: all } = await base
    .order("event_date", { ascending: false })
    .limit(200);
  const mine = (all ?? []).filter(
    (x) => viewer.isAdmin || x.owner_id === viewer.id,
  );
  const pending = viewer.isAdmin
    ? (all ?? [])
        .filter((x) => x.status === "draft" && x.approval_requested_at)
        .sort((a, b) =>
          a.approval_requested_at!.localeCompare(b.approval_requested_at!),
        )
    : [];

  const row = (x: {
    id: string;
    name: string;
    event_date: string;
    status: string;
  }) => (
    <li key={x.id}>
      <Link
        href={`/organiser/${x.id}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted"
      >
        <span>
          <span className="font-medium">{x.name}</span>
          <span className="block text-sm text-muted-foreground">
            {date.format(new Date(x.event_date))}
          </span>
        </span>
        <StatusBadge status={x.status} />
      </Link>
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {result && (
        <p
          role={result === "deleted" ? "status" : "alert"}
          className={
            result === "deleted"
              ? "text-sm text-green-700 dark:text-green-400"
              : "text-sm text-destructive"
          }
        >
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
        </p>
      )}

      {viewer.isAdmin && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{t("pending")}</h2>
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPending")}</p>
          ) : (
            <ul className="flex flex-col gap-2">{pending.map(row)}</ul>
          )}
        </section>
      )}

      <form
        action={createTournament}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">{t("create")}</h2>
        <input type="hidden" name="locale" value={locale} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{t("name")}</Label>
          <Input id="name" name="name" required maxLength={200} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="date">{t("date")}</Label>
          <Input id="date" name="date" type="date" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="venue">{t("venue")}</Label>
          <Input id="venue" name="venue" maxLength={200} />
        </div>
        <div>
          <Button type="submit">{t("createButton")}</Button>
        </div>
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">
          {viewer.isAdmin ? t("all") : t("mine")}
        </h2>
        {mine.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-2">{mine.map(row)}</ul>
        )}
      </section>
    </div>
  );
}
