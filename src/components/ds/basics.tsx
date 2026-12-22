import * as React from "react";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { CheckIcon, SearchIcon } from "./icons";

/** Filter pill or round tab. A real button: pass onClick or wrap in a Link. */
export function Chip({
  selected = false,
  shape = "pill",
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & {
  selected?: boolean;
  /** pill for filters, tab for round tabs */
  shape?: "pill" | "tab";
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "inline-flex h-touch shrink-0 items-center gap-1.5 border-[1.5px] text-body font-semibold",
        shape === "pill" ? "rounded-pill px-4" : "rounded-xl px-5",
        selected
          ? "border-transparent bg-foreground text-background"
          : "border-border bg-transparent text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** The look of a chip, for controls that are neither button nor link. */
export function chipClass(selected: boolean, shape: "pill" | "tab" = "pill") {
  return cn(
    "inline-flex h-touch shrink-0 items-center gap-1.5 border-[1.5px] text-body font-semibold",
    shape === "pill" ? "rounded-pill px-4" : "rounded-xl px-5",
    selected
      ? "border-transparent bg-foreground text-background"
      : "border-border bg-transparent text-foreground",
  );
}

/** A Chip that is a link (filters kept in the URL). */
export function ChipLink({
  selected = false,
  shape = "pill",
  className,
  children,
  ...props
}: React.ComponentProps<typeof Link> & {
  selected?: boolean;
  shape?: "pill" | "tab";
}) {
  return (
    <Link
      aria-current={selected ? "true" : undefined}
      className={cn(chipClass(selected, shape), className)}
      {...props}
    >
      {children}
    </Link>
  );
}

const badgeTones = {
  live: "bg-hit-soft text-hit",
  open: "bg-brand-soft text-brand",
  finished: "bg-surface text-muted-foreground",
  warn: "bg-warn-soft text-warn-text",
  draft: "bg-surface text-muted-foreground",
} as const;

export type BadgeTone = keyof typeof badgeTones;

/** Status is always text plus colour, never colour alone. */
export function Badge({
  tone = "live",
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1.5 rounded-pill px-2.5 py-1 text-label leading-[18px] font-bold whitespace-nowrap",
        badgeTones[tone],
        className,
      )}
      {...props}
    >
      {tone === "live" && (
        <span aria-hidden="true" className="size-2 rounded-pill bg-current" />
      )}
      {children}
    </span>
  );
}

/** Label, input (or any control) and optional hint. */
export function Field({
  label,
  hint,
  htmlFor,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-field className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={htmlFor} className="text-body font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-label text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The Paper input box: 56px high, 12px radius, 1.5px border. */
export const fieldControlClass =
  "h-primary w-full rounded-xl border-[1.5px] border-border bg-transparent px-3.5 text-body text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 outline-none";

export function SearchField({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <div
      className={cn(
        "flex h-[52px] items-center gap-2.5 rounded-xl border-[1.5px] border-border px-4 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
        className,
      )}
    >
      <SearchIcon className="size-5 text-muted-foreground" />
      <input
        type="search"
        className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted-foreground"
        {...props}
      />
    </div>
  );
}

/** Checkbox with a 28px box and a 60px row. Native input underneath. */
export function CheckRow({
  label,
  hint,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  label: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <label className={cn("flex min-h-15 items-center gap-3.5", className)}>
      <input type="checkbox" className="peer sr-only" {...props} />
      <span className="flex size-7 shrink-0 items-center justify-center rounded-sm border-2 border-foreground text-on-brand peer-checked:border-transparent peer-checked:bg-brand peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40 [&>svg]:hidden peer-checked:[&>svg]:block">
        <CheckIcon className="size-[18px]" strokeWidth={3.2} />
      </span>
      <span className="flex flex-col">
        <span className="text-body font-semibold">{label}</span>
        {hint && (
          <span className="text-label text-muted-foreground">{hint}</span>
        )}
      </span>
    </label>
  );
}

/** Selectable card with a radio. Group cards with the same `name`. */
export function RadioCard({
  title,
  subtitle,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "title"> & {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-16 items-center gap-3.5 rounded-2xl border-[1.5px] border-border px-4 has-checked:border-2 has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:ring-3 has-focus-visible:ring-ring/40",
        className,
      )}
    >
      <input type="radio" className="peer sr-only" {...props} />
      <span className="size-6 shrink-0 rounded-pill border-2 border-border bg-background peer-checked:border-[7px] peer-checked:border-brand" />
      <span className="flex flex-1 flex-col">
        <span className="text-body font-semibold">{title}</span>
        {subtitle && (
          <span className="text-label text-muted-foreground">{subtitle}</span>
        )}
      </span>
    </label>
  );
}

/** On/off switch (checkbox with role=switch). */
export function Toggle({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <span className={cn("relative inline-flex h-8 w-14 shrink-0", className)}>
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 z-10 cursor-pointer opacity-0"
        {...props}
      />
      <span className="absolute inset-0 rounded-pill bg-border transition-colors peer-checked:bg-brand peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40" />
      <span className="absolute top-[3px] left-[3px] size-[26px] rounded-pill bg-on-brand transition-transform peer-checked:translate-x-6" />
    </span>
  );
}

/** Quick figure with a caption. */
export function StatTile({
  value,
  label,
  className,
}: {
  value: React.ReactNode;
  label: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col rounded-2xl bg-surface p-3.5",
        className,
      )}
    >
      <div className="font-mono text-title leading-[34px] font-bold">
        {value}
      </div>
      <div className="text-label leading-[18px] text-muted-foreground">
        {label}
      </div>
    </div>
  );
}

const noticeTones = {
  ok: "bg-hit-soft text-hit-text",
  error: "bg-miss-soft text-miss",
  warn: "bg-warn-soft text-warn-text",
  info: "bg-surface text-foreground",
} as const;

/** Message box for results and hints. Errors use role=alert, the rest role=status. The words carry the meaning, not the colour. */
export function Notice({
  tone = "info",
  title,
  className,
  children,
}: {
  tone?: keyof typeof noticeTones;
  title?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-0.5 rounded-xl p-3.5 text-body",
        noticeTones[tone],
        className,
      )}
    >
      {title && <p className="font-bold">{title}</p>}
      {children && <div className="text-label">{children}</div>}
    </div>
  );
}

/** Progress through ordered steps: a bar and a name per step. */
export function StepTrack({
  steps,
  current,
  className,
}: {
  steps: string[];
  /** Index of the step we are on; earlier steps are filled. */
  current: number;
  className?: string;
}) {
  return (
    <ol className={cn("flex gap-2", className)}>
      {steps.map((step, i) => (
        <li
          key={step}
          aria-current={i === current ? "step" : undefined}
          className="flex min-w-0 flex-1 flex-col gap-1.5"
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 rounded-pill",
              i <= current ? "bg-brand" : "bg-border",
            )}
          />
          <span
            className={cn(
              "text-label leading-5",
              i === current && "font-bold",
              i > current && "text-muted-foreground",
            )}
          >
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}
