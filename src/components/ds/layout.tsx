import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CrossIcon,
} from "./icons";

type LinkHref = React.ComponentProps<typeof Link>["href"];

/** Back chevron plus the parent page name. 48px touch target. */
export function BackLink({
  href,
  children,
  className,
}: {
  href: LinkHref;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-touch items-center gap-1 px-2 text-body text-muted-foreground",
        className,
      )}
    >
      <ChevronLeftIcon className="text-foreground" strokeWidth={2.2} />
      {children}
    </Link>
  );
}

/** Screen title with optional subtitle and trailing action. */
export function PageHeader({
  title,
  subtitle,
  trailing,
  back,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  /** A BackLink, shown above the title */
  back?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col px-4 pt-1 pb-3", className)}>
      {back}
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="text-title font-bold tracking-tight">{title}</h1>
          {subtitle && (
            <p className="text-label leading-5 text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
        {trailing}
      </div>
    </div>
  );
}

/** Tournament-style heading: status badge, title, meta line. */
export function TitleBlock({
  title,
  meta,
  badge,
  className,
}: {
  title: React.ReactNode;
  meta?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2 px-4 pb-4", className)}>
      {badge}
      <h1 className="text-title font-bold tracking-tight">{title}</h1>
      {meta && <p className="text-body text-muted-foreground">{meta}</p>}
    </div>
  );
}

/** Top bar of a task screen (scoring): back, title, subtitle, trailing badge. */
export function AppBar({
  title,
  subtitle,
  back,
  trailing,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** A link or button for going back */
  back?: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 border-b px-4 pt-1 pb-3",
        className,
      )}
    >
      {back}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="text-[18px] leading-6 font-bold">{title}</div>
        {subtitle && (
          <div className="text-label leading-5 text-muted-foreground">
            {subtitle}
          </div>
        )}
      </div>
      {trailing && <div className="flex shrink-0 items-center">{trailing}</div>}
    </div>
  );
}

/** Dark call-to-action card (home, live tournament). */
export function HeroCard({
  eyebrow,
  title,
  meta,
  children,
  className,
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  /** The action, normally a Button */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "dark flex flex-col gap-2.5 rounded-lg bg-surface p-4 text-foreground",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-label leading-[18px] font-bold text-hit">
        <span aria-hidden="true" className="size-2.5 rounded-pill bg-hit" />
        {eyebrow}
      </div>
      <div className="text-[24px] leading-[30px] font-bold">{title}</div>
      {meta && <div className="text-body text-muted-foreground">{meta}</div>}
      {children}
    </div>
  );
}

/** Avatar with initials, name and meta. */
export function ProfileHeader({
  initials,
  photoUrl,
  name,
  meta,
  className,
}: {
  initials: string;
  /** Public photo, when the shooter opted in. Replaces the initials. */
  photoUrl?: string | null;
  name: React.ReactNode;
  meta?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-4 px-4 pt-2 pb-4", className)}>
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt=""
          className="size-[72px] shrink-0 rounded-pill object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex size-[72px] shrink-0 items-center justify-center rounded-pill bg-brand-soft text-title font-bold text-brand"
        >
          {initials}
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="text-title leading-[34px] font-bold tracking-tight">
          {name}
        </h1>
        {meta && <div className="text-body text-muted-foreground">{meta}</div>}
      </div>
    </div>
  );
}

/**
 * Expandable row. Uses a native <details>, so it works without JavaScript.
 * `trailing` is a badge or value shown before the chevron.
 */
export function Accordion({
  title,
  subtitle,
  trailing,
  defaultOpen = false,
  className,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className={cn(
        "group overflow-clip rounded-2xl border-[1.5px] border-border",
        className,
      )}
    >
      <summary className="flex min-h-primary cursor-pointer list-none items-center gap-3 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-body font-semibold">{title}</span>
          {subtitle && (
            <span className="text-label leading-[18px] text-muted-foreground">
              {subtitle}
            </span>
          )}
        </span>
        {trailing}
        <ChevronRightIcon className="text-muted-foreground group-open:hidden" />
        <ChevronUpIcon className="hidden text-muted-foreground group-open:block" />
      </summary>
      <div className="flex flex-col gap-2 border-t p-3.5">{children}</div>
    </details>
  );
}

/** Hover, pressed and keyboard-focus look shared by every clickable card and row. */
const CARD_LINK_STATES =
  "transition-colors hover:bg-surface active:bg-brand-soft has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";

/** The one link of a clickable card: its `::after` covers the whole card. */
export function CardLink({
  href,
  className,
  children,
}: {
  href: LinkHref;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "outline-none after:absolute after:inset-0 after:content-['']",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/**
 * A card whose whole surface is its main action. Put one `CardLink` inside;
 * secondary controls need `relative z-10` so they stay clickable.
 */
export function ClickableCard({
  tone = "default",
  className,
  children,
}: {
  tone?: "default" | "live";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card
      tone={tone}
      className={cn(
        "relative transition-colors hover:bg-surface active:bg-brand-soft has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-brand",
        className,
      )}
    >
      {children}
    </Card>
  );
}

/** A whole card that links somewhere, with a chevron. */
export function LinkCard({
  href,
  tone = "default",
  className,
  children,
}: {
  href: LinkHref;
  tone?: "default" | "live";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-16 items-center gap-3.5 rounded-lg px-4 py-3",
        CARD_LINK_STATES,
        tone === "live"
          ? "border-2 border-hit"
          : "border-[1.5px] border-border",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">{children}</span>
      <ChevronRightIcon className="text-muted-foreground" />
    </Link>
  );
}

/** Ranked leaderboard row (mobile). */
export function ListRow({
  rank,
  name,
  meta,
  points,
  rankTone = "default",
  leader = false,
  wide = false,
  href,
  className,
}: {
  rank: React.ReactNode;
  name: React.ReactNode;
  meta?: React.ReactNode;
  points?: React.ReactNode;
  /** accent for the leader, muted below the podium */
  rankTone?: "accent" | "default" | "muted";
  /** Highlights the row with a surface and a left bar */
  leader?: boolean;
  /** Wider rank column for labels such as 1st or 3rd */
  wide?: boolean;
  /** Makes the whole row one link (the name is its accessible name) */
  href?: LinkHref;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex h-19 shrink-0 items-center gap-3 border-b pr-4",
        href && CARD_LINK_STATES,
        leader ? "border-l-4 bg-surface pl-3" : "pl-4",
        className,
      )}
    >
      <div
        className={cn(
          "shrink-0 font-mono text-title leading-[34px] font-bold whitespace-pre",
          wide ? "w-14" : "w-10",
          rankTone === "accent" && "text-brand",
          rankTone === "muted" && "text-muted-foreground",
        )}
      >
        {rank}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="truncate text-[18px] leading-[22px] font-semibold">
          {href ? <CardLink href={href}>{name}</CardLink> : name}
        </div>
        {meta && (
          <div className="text-label leading-[18px] text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
      {points != null && (
        <div className="w-18 shrink-0 text-right font-mono text-[24px] leading-[30px] font-bold">
          {points}
        </div>
      )}
    </div>
  );
}

/** Row for the 1080p display mode. Always dark: wrap the board in `.dark`. */
export function DisplayRow({
  rank,
  name,
  country,
  category,
  round,
  points,
  rankTone = "default",
  leader = false,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  rank: React.ReactNode;
  name: React.ReactNode;
  country?: React.ReactNode;
  /** Named in a list that mixes categories */
  category?: React.ReactNode;
  round?: React.ReactNode;
  points: React.ReactNode;
  rankTone?: "accent" | "default" | "muted";
  leader?: boolean;
}) {
  return (
    <div
      {...props}
      className={cn(
        "flex h-32 shrink-0 items-center gap-8 border-b px-6",
        leader && "bg-surface",
        className,
      )}
    >
      <div
        className={cn(
          "w-24 shrink-0 font-mono text-[72px] leading-[88px] font-bold",
          rankTone === "accent" && "text-brand",
          rankTone === "muted" && "text-muted-foreground",
        )}
      >
        {rank}
      </div>
      <div className="min-w-0 flex-1 truncate text-[52px] leading-16 font-semibold">
        {name}
      </div>
      <div className="w-30 shrink-0 text-heading text-muted-foreground">
        {country}
      </div>
      {category && (
        <div className="w-55 shrink-0 truncate text-heading text-muted-foreground">
          {category}
        </div>
      )}
      <div className="w-55 shrink-0 text-heading text-muted-foreground">
        {round}
      </div>
      <div className="w-50 shrink-0 text-right font-mono text-[72px] leading-[88px] font-bold">
        {points}
      </div>
    </div>
  );
}

/** Tab-bar item. Pass `href`; `active` marks the current page. */
export function NavItem({
  href,
  active = false,
  children,
}: {
  href: LinkHref;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-primary flex-1 flex-col items-center justify-center gap-0.5 text-label leading-[18px]",
        active ? "font-bold text-brand" : "font-medium text-muted-foreground",
      )}
    >
      {children}
      {active && (
        <span
          aria-hidden="true"
          className="h-[3px] w-6 rounded-[2px] bg-brand"
        />
      )}
    </Link>
  );
}

/** Bottom tab bar (scoring). Children are NavItems. */
export function BottomNav({
  label,
  className,
  children,
}: {
  /** Accessible name of the navigation landmark */
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className={cn("flex border-t bg-background px-2 pt-2 pb-7", className)}
    >
      {children}
    </nav>
  );
}

/** Pinned bottom bar for form actions. Children are Buttons (use `flex-1`). */
export function ActionBar({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-3 border-t bg-background px-4 pt-3 pb-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Full-screen task sheet (Paper "FullScreenSheet"): title and subtitle with a
 * 48px close link on top, a scrolling body and a Back button in the footer.
 * Covers the page, including the site header. `closeHref` is where the close
 * link and the Back button go; the words come in as props, already translated.
 * With `onClose` (client components) a plain tap closes the sheet at once
 * without a navigation; the links stay real links for a new tab or no script.
 */
export function FullScreenSheet({
  title,
  subtitle,
  closeHref,
  onClose,
  closeLabel,
  backLabel,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  closeHref: LinkHref;
  onClose?: () => void;
  closeLabel: string;
  backLabel: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  const close = onClose
    ? {
        prefetch: false,
        onClick: (e: React.MouseEvent) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          onClose();
        },
      }
    : {};
  return (
    <section
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
    >
      <div className="flex shrink-0 items-center gap-3 border-b py-2 pr-2 pl-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 id={titleId} className="text-lead leading-7 font-bold">
            {title}
          </h1>
          {subtitle && (
            <p className="text-label leading-5 text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
        <Link
          href={closeHref}
          {...close}
          aria-label={closeLabel}
          className="flex size-touch shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-brand"
        >
          <CrossIcon strokeWidth={2.2} />
        </Link>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {children}
      </div>
      <div className="shrink-0 border-t p-4">
        <Link
          href={closeHref}
          {...close}
          className={buttonVariants({
            variant: "outline",
            size: "primary",
            className: "w-full",
          })}
        >
          {backLabel}
        </Link>
      </div>
    </section>
  );
}
