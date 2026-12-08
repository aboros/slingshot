import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error === "link" && (
          <p role="alert" className="text-sm text-destructive">
            {t("linkInvalid")}
          </p>
        )}
        <LoginForm />
        <p className="text-sm text-muted-foreground">{t("adultsOnly")}</p>
        <p className="text-sm text-muted-foreground">{t("englishEmail")}</p>
      </CardContent>
    </Card>
  );
}
