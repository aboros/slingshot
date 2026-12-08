"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  const t = useTranslations("Print");
  return (
    <Button className="print:hidden" onClick={() => window.print()}>
      {t("print")}
    </Button>
  );
}
