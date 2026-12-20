import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("Errors");
  return (
    <div className="flex flex-col items-center gap-4 pt-30 text-center">
      <h1 className="text-title font-bold tracking-tight">
        {t("notFoundTitle")}
      </h1>
      <p className="text-body text-muted-foreground">{t("notFoundText")}</p>
      <Link
        href="/tournaments"
        className={buttonVariants({
          size: "primary",
          className: "self-stretch",
        })}
      >
        {t("toTournaments")}
      </Link>
    </div>
  );
}
