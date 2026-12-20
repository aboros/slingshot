import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ds";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  params,
  searchParams,
}: PageProps<"/[locale]/login">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Login");
  const { error } = await searchParams;

  return (
    <div className="flex flex-col gap-4 pt-12">
      <PageHeader
        className="px-0"
        title={t("title")}
        subtitle={t("description")}
      />
      {error === "link" && (
        <p
          role="alert"
          className="rounded-xl bg-miss-soft p-3.5 text-body text-miss"
        >
          {t("linkInvalid")}
        </p>
      )}
      <LoginForm />
      <p className="text-label text-muted-foreground">{t("adultsOnly")}</p>
      <p className="text-label text-muted-foreground">{t("englishEmail")}</p>
    </div>
  );
}
