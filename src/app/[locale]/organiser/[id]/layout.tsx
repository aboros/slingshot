import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { Link, redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OrganiserTabs } from "./tabs";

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
  const ts = await getTranslations("Status");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        className="px-0"
        title={tournament.name}
        subtitle={`${t("manageSubtitle")} · ${ts(
          tournament.status as "draft" | "open" | "live" | "finished",
        )}`}
      />
      <OrganiserTabs
        id={id}
        label={t("sections")}
        statusLabel={t("navStatus")}
        editLabel={t("navEdit")}
        groups={[
          [
            { path: "/details", label: t("details") },
            { path: "/rules", label: t("navRules") },
            { path: "/entries", label: t("navEntries") },
            { path: "/scorers", label: t("navScorers") },
          ],
          [
            { path: "/shots", label: t("navShots") },
            { path: "/audit", label: t("navAudit") },
          ],
        ]}
      />
      {children}
      <Link
        href={`/tournaments/${id}`}
        className={buttonVariants({ variant: "ghost", size: "touch" })}
      >
        {t("publicPage")}
      </Link>
    </div>
  );
}
