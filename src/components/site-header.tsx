import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getViewer } from "@/lib/auth";

export async function SiteHeader() {
  const t = await getTranslations("Common");
  const tn = await getTranslations("Nav");
  const viewer = await getViewer();
  return (
    <header className="border-b">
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
