import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/ds/submit-button";
import {
  Accordion,
  Field,
  LinkCard,
  ResultFlash,
  PageHeader,
  fieldControlClass,
} from "@/components/ds";
import { entryCounts } from "@/lib/entry-count";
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

  const counts = await entryCounts(supabase, [
    ...new Set([...mine, ...pending].map((x) => x.id)),
  ]);
  const row = (x: {
    id: string;
    name: string;
    event_date: string;
    status: string;
  }) => (
    <li key={x.id}>
      <LinkCard
        href={`/organiser/${x.id}`}
        tone={x.status === "live" ? "live" : "default"}
      >
        <span>
          <StatusBadge status={x.status} />
        </span>
        <span className="text-lead font-bold">{x.name}</span>
        <span className="text-label text-muted-foreground">
          {date.format(new Date(x.event_date))} ·{" "}
          {t("entryCount", { count: counts.get(x.id) ?? 0 })}
        </span>
      </LinkCard>
    </li>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="px-0"
        title={t("title")}
        subtitle={t("listSubtitle")}
      />
      {result && (
        <ResultFlash
          tone={result === "deleted" ? "success" : "error"}
          message={
            t.has(`results.${result}`)
              ? t(`results.${result}`)
              : t("results.error")
          }
        />
      )}

      {viewer.isAdmin && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lead font-bold">{t("pending")}</h2>
          {pending.length === 0 ? (
            <p className="text-body text-muted-foreground">{t("noPending")}</p>
          ) : (
            <ul className="flex flex-col gap-3">{pending.map(row)}</ul>
          )}
        </section>
      )}

      <Accordion title={t("create")} defaultOpen={mine.length === 0}>
        <form action={createTournament} className="flex flex-col gap-4 pt-1">
          <input type="hidden" name="locale" value={locale} />
          <Field label={t("name")} htmlFor="name">
            <input
              id="name"
              name="name"
              required
              maxLength={200}
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("date")} htmlFor="date">
            <input
              id="date"
              name="date"
              type="date"
              required
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("venue")} htmlFor="venue">
            <input
              id="venue"
              name="venue"
              maxLength={200}
              className={fieldControlClass}
            />
          </Field>
          <SubmitButton size="primary">{t("createButton")}</SubmitButton>
        </form>
      </Accordion>

      <section className="flex flex-col gap-3">
        <h2 className="text-lead font-bold">
          {viewer.isAdmin ? t("all") : t("mine")}
        </h2>
        {mine.length === 0 ? (
          <p className="text-body text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="flex flex-col gap-3">{mine.map(row)}</ul>
        )}
      </section>
    </div>
  );
}
