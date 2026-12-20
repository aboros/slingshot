"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { ChevronDownIcon } from "@/components/ds/icons";

// Language names are shown in their own language, so they are not translated.
const LANGUAGE_NAMES: Record<Locale, string> = {
  hu: "Magyar",
  en: "English",
  ro: "Română",
  cs: "Čeština",
};

/** Language select of the SiteHeader: a native <details> dropdown of links. */
export function LanguageSwitcher() {
  const t = useTranslations("Common");
  const locale = useLocale() as Locale;
  const pathname = usePathname();

  return (
    <details className="group relative">
      <summary
        aria-label={t("language")}
        className="flex h-touch cursor-pointer list-none items-center gap-1.5 rounded-xl border-[1.5px] border-border px-3.5 text-body font-semibold [&::-webkit-details-marker]:hidden"
      >
        <span lang={locale}>{locale.toUpperCase()}</span>
        <ChevronDownIcon className="size-3.5" strokeWidth={2.6} />
      </summary>
      <ul className="absolute right-0 z-20 mt-2 min-w-40 rounded-xl border-[1.5px] border-border bg-background p-1">
        {routing.locales.map((l) => (
          <li key={l}>
            <Link
              href={pathname}
              locale={l}
              lang={l}
              aria-current={l === locale ? "true" : undefined}
              className={
                "flex h-touch items-center rounded-lg px-3 text-body " +
                (l === locale ? "bg-brand-soft font-bold" : "font-medium")
              }
            >
              {LANGUAGE_NAMES[l]}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
