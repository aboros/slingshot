import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link, redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function ManageLayout({
  children,
  params,
}: LayoutProps<"/[locale]/organiser/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const supabase = await createClient();
  // RLS hides a Draft from everyone but its owner and admins.
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, name, status, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!tournament) notFound();
  if (
    !viewer.isAdmin &&
    !(viewer.isOrganiser && tournament.owner_id === viewer.id)
  )
    redirect({ href: `/tournaments/${id}`, locale });
  const t = await getTranslations("Organiser");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{tournament.name}</h1>
        <StatusBadge status={tournament.status} />
      </div>
      <nav aria-label={t("sections")} className="flex flex-wrap gap-2">
        {(
          [
            ["", t("navOverview")],
            ["/rules", t("navRules")],
            ["/entries", t("navEntries")],
            ["/scorers", t("navScorers")],
            ["/shots", t("navShots")],
            ["/audit", t("navAudit")],
          ] as const
        ).map(([path, label]) => (
          <Link
            key={path}
            href={`/organiser/${id}${path}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {label}
          </Link>
        ))}
        <Link
          href={`/tournaments/${id}`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {t("publicPage")}
        </Link>
      </nav>
      {children}
    </div>
  );
}
