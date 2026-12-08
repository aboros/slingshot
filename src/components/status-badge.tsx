import { useTranslations } from "next-intl";

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("Status");
  return (
    <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
      {t(status as "draft" | "open" | "live" | "finished")}
    </span>
  );
}
