// Frame shared by the public tournament pages that switch views in the browser
// (leaderboard and statistics).
import { useTranslations } from "next-intl";
import { AppBar, Badge } from "@/components/ds";
import { ChevronLeftIcon } from "@/components/ds/icons";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Wider than the page column on large screens: lists, tables and charts use it. */
export function WideView({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 -mt-4 flex flex-col lg:relative lg:left-1/2 lg:mx-0 lg:w-[min(100vw-4rem,1280px)] lg:-translate-x-1/2">
      {children}
    </div>
  );
}

/** The status chip. Only a Live tournament reports the connection. */
export function useStatusBadge(status: string, connected: boolean) {
  const t = useTranslations("Leaderboard");
  const ts = useTranslations("Status");
  if (status === "live")
    return {
      tone: connected ? ("live" as const) : ("warn" as const),
      label: connected ? t("live") : t("reconnecting"),
    };
  const tone =
    status === "finished" ? ("finished" as const) : ("open" as const);
  return { tone, label: ts(tone) };
}

export function TournamentBar({
  title,
  subtitle,
  backHref,
  backLabel,
  badge,
}: {
  title: string;
  subtitle: string;
  backHref: string;
  backLabel: string;
  badge: ReturnType<typeof useStatusBadge>;
}) {
  return (
    <AppBar
      className="pt-2"
      back={
        <Link
          href={backHref}
          aria-label={backLabel}
          className="flex size-touch shrink-0 items-center justify-center rounded-xl"
        >
          <ChevronLeftIcon strokeWidth={2.2} />
        </Link>
      }
      title={<h1>{title}</h1>}
      subtitle={subtitle}
      trailing={
        <Badge tone={badge.tone} role="status">
          {badge.label}
        </Badge>
      }
    />
  );
}

/** A sideways-scrolling group of view chips. */
export function ViewChips({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-2 overflow-x-auto border-b px-4 py-3 lg:border-b-0 lg:p-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
