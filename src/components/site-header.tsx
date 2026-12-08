import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";

export async function SiteHeader() {
  const t = await getTranslations("Common");
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 p-4">
        <Link href="/" className="font-semibold">
          {t("appName")}
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
