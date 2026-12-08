import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function SiteHeader() {
  const t = await getTranslations("Common");
  const tn = await getTranslations("Nav");
  const viewer = await getViewer();
  const supabase = await createClient();
  const { count: assigned } = viewer
    ? await supabase
        .from("tournament_scorers")
        .select("tournament_id", { count: "exact", head: true })
        .eq("user_id", viewer.id)
    : { count: 0 };
  const canScore =
    !!viewer && (viewer.isAdmin || viewer.isOrganiser || !!assigned);
  return (
    <header className="border-b print:hidden">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 p-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/" className="font-semibold">
            {t("appName")}
          </Link>
          <nav aria-label={tn("main")} className="flex flex-wrap gap-3 text-sm">
            <Link href="/tournaments">{tn("tournaments")}</Link>
            {(viewer?.isOrganiser || viewer?.isAdmin) && (
              <Link href="/organiser">{tn("organiser")}</Link>
            )}
            <Link href="/wsa">{tn("wsa")}</Link>
            {canScore && <Link href="/score">{tn("score")}</Link>}
            {viewer && <Link href="/profile">{tn("profile")}</Link>}
            {viewer?.isAdmin && <Link href="/admin/users">{tn("users")}</Link>}
            {viewer?.isAdmin && (
              <Link href="/admin/players">{tn("players")}</Link>
            )}
          </nav>
        </div>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
