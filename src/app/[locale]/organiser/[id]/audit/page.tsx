import { getTranslations, setRequestLocale } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

const PAGE_SIZE = 50;

export default async function AuditPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/audit">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Audit");
  const sp = await searchParams;
  const page = Math.max(
    0,
    Number(typeof sp.page === "string" ? sp.page : 0) || 0,
  );

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("audit_log")
    .select("id, at, actor, table_name, action, row_id, old_data, new_data")
    .eq("tournament_id", id)
    .order("id", { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const shown = (rows ?? []).slice(0, PAGE_SIZE);
  const more = (rows ?? []).length > PAGE_SIZE;

  const actors = [...new Set(shown.map((r) => r.actor).filter(Boolean))];
  const { data: names } = actors.length
    ? await supabase.rpc("tournament_user_names", {
        p_tournament: id,
        p_ids: actors as string[],
      })
    : { data: [] };
  const nameOf = (u: string | null) =>
    u
      ? ((names ?? []).find((n) => n.user_id === u)?.display_name ??
        t("unknownUser"))
      : t("system");
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "medium",
  });

  function summary(r: (typeof shown)[number]) {
    const n = (r.new_data ?? {}) as Record<string, unknown>;
    const o = (r.old_data ?? {}) as Record<string, unknown>;
    const d = { ...o, ...n };
    const parts: string[] = [];
    if (d.round_number != null) parts.push(`${t("round")} ${d.round_number}`);
    if (d.position != null) parts.push(`#${d.position}`);
    if (typeof d.hit === "boolean") parts.push(d.hit ? t("hit") : t("miss"));
    if (r.action === "UPDATE" && n.voided_at && !o.voided_at)
      parts.push(t("voided"));
    return parts.join(" · ");
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-label text-muted-foreground">{t("hint")}</p>
      {shown.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-0.5 rounded-xl bg-surface p-3.5"
            >
              <span className="text-body font-semibold">
                {r.action} {r.table_name}
                {summary(r) && ` · ${summary(r)}`}
              </span>
              <span className="text-label text-muted-foreground">
                {nameOf(r.actor)} ·{" "}
                <time dateTime={r.at}>{fmt.format(new Date(r.at))}</time>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        {page > 0 && (
          <Link
            href={{
              pathname: `/organiser/${id}/audit`,
              query: { page: page - 1 },
            }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("newer")}
          </Link>
        )}
        {more && (
          <Link
            href={{
              pathname: `/organiser/${id}/audit`,
              query: { page: page + 1 },
            }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("older")}
          </Link>
        )}
      </div>
    </div>
  );
}
