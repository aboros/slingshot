import { getTranslations } from "next-intl/server";
import { ResultFlash } from "@/components/ds";

const OK = new Set([
  "created",
  "saved",
  "requested",
  "withdrawn",
  "approved",
  "started",
  "finished",
  "reopened",
  "startUndone",
  "duplicated",
]);

/** The message for a `?result=` code on the Status and Details tabs. */
export async function OrganiserResult({ result }: { result: unknown }) {
  if (typeof result !== "string" || !result) return null;
  const t = await getTranslations("Organiser");
  return (
    <ResultFlash
      tone={OK.has(result) ? "success" : "error"}
      message={
        t.has(`results.${result}`) ? t(`results.${result}`) : t("results.error")
      }
    />
  );
}
