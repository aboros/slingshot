import { defineRouting } from "next-intl/routing";

export const locales = ["hu", "en", "ro", "cs"] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  // Used when neither the saved preference nor the browser matches a locale.
  defaultLocale: "en",
  // The locale is always part of the URL (PRD section 9).
  localePrefix: "always",
});
