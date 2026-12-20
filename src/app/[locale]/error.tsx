"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Errors");
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-4 pt-30 text-center"
    >
      <h1 className="text-title font-bold tracking-tight">{t("errorTitle")}</h1>
      <p className="text-body text-muted-foreground">{t("errorText")}</p>
      <Button size="primary" className="self-stretch" onClick={reset}>
        {t("retry")}
      </Button>
    </div>
  );
}
