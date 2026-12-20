import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NavProgress } from "@/components/nav-progress";
import { MenuIcon } from "@/components/ds/icons";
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
  const links = [
    { href: "/tournaments", label: tn("tournaments"), show: true },
    {
      href: "/organiser",
      label: tn("organiser"),
      show: !!(viewer?.isOrganiser || viewer?.isAdmin),
    },
    { href: "/wsa", label: tn("wsa"), show: true },
    { href: "/score", label: tn("score"), show: canScore },
    { href: "/profile", label: tn("profile"), show: !!viewer },
    { href: "/admin/users", label: tn("users"), show: !!viewer?.isAdmin },
    { href: "/admin/players", label: tn("players"), show: !!viewer?.isAdmin },
  ].filter((l) => l.show);
  return (
    <header className="relative border-b print:hidden">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 pt-3 pb-2">
        <Link href="/" className="flex-1 text-lead font-bold tracking-tight">
          {t("appName")}
        </Link>
        <LanguageSwitcher />
        <details className="group relative">
          <summary
            aria-label={tn("menu")}
            className="flex h-touch w-12 cursor-pointer list-none items-center justify-center rounded-xl border-[1.5px] border-border [&::-webkit-details-marker]:hidden"
          >
            <MenuIcon className="size-[22px]" strokeWidth={2.2} />
          </summary>
          <nav
            aria-label={tn("main")}
            className="absolute right-0 z-20 mt-2 flex min-w-56 flex-col rounded-xl border-[1.5px] border-border bg-background p-1"
          >
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="flex h-touch items-center rounded-lg px-3 text-body font-medium"
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </details>
      </div>
      <NavProgress label={t("loading")} />
    </header>
  );
}
