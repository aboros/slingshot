import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";

/** Server Actions cannot read the locale from the URL: forms send it as a hidden field. */
export function localeOf(formData: FormData): (typeof routing.locales)[number] {
  const v = formData.get("locale");
  return hasLocale(routing.locales, v) ? v : routing.defaultLocale;
}

export const str = (formData: FormData, key: string) =>
  String(formData.get(key) ?? "");

/** Result code for a failed database call, for ?result=<code> redirects. */
export function resultFor(
  error: { code?: string; message: string } | null,
  fallback = "error",
) {
  if (!error) return null;
  const m = error.message.match(/^([a-z_]+)(?::|$)/);
  if (m) return m[1];
  if (error.message.includes("cannot enter a Kids category"))
    return "kidsLinked";
  if (error.code === "42501") return "forbidden";
  if (error.code === "23505") return "duplicate";
  return fallback;
}
