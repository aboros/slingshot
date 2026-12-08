"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

// Language names are shown in their own language, so they are not translated.
const LANGUAGE_NAMES: Record<Locale, string> = {
  hu: "Magyar",
  en: "English",
  ro: "Română",
  cs: "Čeština",
};

export function LanguageSwitcher() {
  const t = useTranslations("Common");
  const locale = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={t("language")}>
      <ul className="flex gap-3 text-sm">
        {routing.locales.map((l) => (
          <li key={l}>
            <Link
              href={pathname}
              locale={l}
              lang={l}
              aria-current={l === locale ? "true" : undefined}
              className={
                l === locale
                  ? "font-semibold underline"
                  : "text-muted-foreground hover:underline"
              }
            >
              {LANGUAGE_NAMES[l]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
