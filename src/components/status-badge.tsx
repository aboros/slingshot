import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds";

type Status = "draft" | "open" | "live" | "finished";

/** Tournament status: always text plus colour. */
export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("Status");
  return <Badge tone={status as Status}>{t(status as Status)}</Badge>;
}
