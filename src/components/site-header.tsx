import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NavProgress } from "@/components/nav-progress";
import { HeaderMenu } from "@/components/header-menu";
import { SubmitButton } from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { signOut } from "@/app/[locale]/login/actions";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function SiteHeader() {
  const t = await getTranslations("Common");
  const tn = await getTranslations("Nav");
  const locale = await getLocale();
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
  const links = [
    { href: "/tournaments", label: tn("tournaments"), show: true },
    {
      href: "/organiser",
      label: tn("organiser"),
      show: !!(viewer?.isOrganiser || viewer?.isAdmin),
    },
    {
      href: "/guests",
      label: tn("myGuests"),
      show: !!(viewer?.isOrganiser || viewer?.isAdmin),
    },
    { href: "/wsa", label: tn("wsa"), show: true },
    { href: "/score", label: tn("score"), show: canScore },
    { href: "/profile", label: tn("profile"), show: !!viewer },
  ].filter((l) => l.show);
  const adminLinks = viewer?.isAdmin
    ? [
        { href: "/admin/users", label: tn("users") },
        { href: "/admin/players", label: tn("players") },
      ]
    : [];
  const footer = viewer ? (
    <form action={signOut}>
      <input type="hidden" name="locale" value={locale} />
      <SubmitButton variant="outline" size="primary" className="w-full">
        {tn("signOut")}
      </SubmitButton>
    </form>
  ) : (
    <Link href="/login" className={buttonVariants({ size: "primary" })}>
      {tn("signIn")}
    </Link>
  );
  return (
    <header className="relative border-b print:hidden">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 pt-3 pb-2">
        <Link href="/" className="flex-1 text-lead font-bold tracking-tight">
          {t("appName")}
        </Link>
        <LanguageSwitcher />
        <HeaderMenu
          links={links}
          adminLinks={adminLinks}
          adminLabel={tn("admin")}
          title={tn("menu")}
          closeLabel={tn("close")}
          navLabel={tn("main")}
          footer={footer}
        />
      </div>
      <NavProgress label={t("loading")} />
    </header>
  );
}
