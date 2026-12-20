import * as React from "react";
import { cn } from "@/lib/utils";
import { CheckIcon, CrossIcon } from "./icons";
import { Spinner } from "./spinner";

/**
 * Big Hit / Miss button. `large` fills the scoring screen (min 200px),
 * `compact` (96px) is for lists such as shoot-offs. Both are above the 88px
 * minimum. The icon and the label carry the meaning, not only the colour.
 */
export function ScoreButton({
  kind,
  size = "large",
  loading = false,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children"> & {
  kind: "hit" | "miss";
  /** The write is running: spinner instead of the icon, `aria-busy`, not dimmed (the other button is) */
  loading?: boolean;
  size?: "large" | "compact";
  /** The label, translated by the caller */
  children: React.ReactNode;
}) {
  const compact = size === "compact";
  const Icon = kind === "hit" ? CheckIcon : CrossIcon;
  return (
    <button
      type="button"
      aria-busy={loading || undefined}
      className={cn(
        "flex flex-1 items-center justify-center font-bold",
        compact
          ? "min-h-24 flex-row gap-3 rounded-lg text-[24px] leading-[30px]"
          : "min-h-50 flex-col gap-2.5 rounded-[20px] text-title leading-[34px]",
        kind === "hit"
          ? "bg-hit text-background"
          : "border-[3px] border-miss bg-miss-soft text-miss",
        "disabled:opacity-50 aria-busy:disabled:opacity-100",
        className,
      )}
      {...props}
    >
      {loading ? (
        <Spinner size={compact ? 32 : 44} className="text-current" />
      ) : (
        <Icon className={compact ? "size-8" : "size-11"} strokeWidth={2.6} />
      )}
      {children}
    </button>
  );
}

/**
 * One shot slot: done (tick), miss (cross), now (being scored) or next
 * (dashed). The label should say the result in words, not only the icon.
 */
export function SlotTile({
  state,
  children,
  className,
}: {
  state: "done" | "miss" | "now" | "next";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-current={state === "now" ? "step" : undefined}
      className={cn(
        "flex h-primary flex-1 items-center justify-center gap-1.5 rounded-xl text-body leading-5",
        state === "done" && "bg-hit-soft font-bold text-hit",
        state === "miss" && "bg-miss-soft font-bold text-miss",
        state === "now" &&
          "border-[2.5px] border-brand bg-hit-soft font-bold text-brand",
        state === "next" &&
          "border-[1.5px] border-dashed border-border font-semibold text-muted-foreground",
        className,
      )}
    >
      {state === "done" && <CheckIcon className="size-5" strokeWidth={3} />}
      {state === "miss" && <CrossIcon className="size-5" strokeWidth={3} />}
      {children}
    </div>
  );
}

/**
 * Shooter in the scoring list: name, meta and either progress (n/total) or a
 * Done pill. The card is the link/button, so it is at least 88px high.
 */
export function ShooterRow({
  name,
  meta,
  progress,
  total,
  done = false,
  doneLabel,
  className,
}: {
  name: React.ReactNode;
  meta?: React.ReactNode;
  /** Rounds finished */
  progress: number;
  total: number;
  done?: boolean;
  /** Translated "Done" */
  doneLabel: string;
  className?: string;
}) {
  const pct = total > 0 ? Math.min(100, (progress / total) * 100) : 0;
  return (
    <div
      className={cn(
        "flex min-h-hit items-center gap-3 rounded-lg p-4",
        done
          ? "border-2 border-hit bg-hit-soft"
          : "border-[1.5px] border-border",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="text-[18px] leading-[22px] font-semibold">{name}</div>
        {meta && (
          <div className="text-label leading-[18px] text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
      {done ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-hit px-3 py-1.5 text-label leading-[18px] font-bold text-background">
          <CheckIcon className="size-4" strokeWidth={3} />
          {doneLabel}
        </span>
      ) : (
        <div className="flex w-18 shrink-0 flex-col items-end gap-1.5">
          <div className="font-mono text-body leading-5 font-bold">
            {progress}/{total}
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={progress}
            className="h-1.5 w-18 overflow-clip rounded-pill bg-border"
          >
            <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Current shooter, round and running total on the scoring screen. */
export function ScoreSummary({
  name,
  meta,
  points,
  unit,
  className,
}: {
  name: React.ReactNode;
  meta?: React.ReactNode;
  points: React.ReactNode;
  unit?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3 px-4 pt-4 pb-3", className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="text-[24px] leading-[30px] font-bold">{name}</div>
        {meta && (
          <div className="text-label leading-5 text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
      <div className="flex flex-col items-end">
        <div className="font-mono text-display leading-11 font-bold">
          {points}
        </div>
        {unit && (
          <div className="text-label leading-[18px] text-muted-foreground">
            {unit}
          </div>
        )}
      </div>
    </div>
  );
}

/** − value + control. The buttons are 52px. */
export function Stepper({
  value,
  onDecrease,
  onIncrease,
  decreaseLabel,
  increaseLabel,
  className,
}: {
  value: React.ReactNode;
  onDecrease?: () => void;
  onIncrease?: () => void;
  /** Accessible names, translated by the caller */
  decreaseLabel: string;
  increaseLabel: string;
  className?: string;
}) {
  const btn =
    "flex size-13 shrink-0 items-center justify-center rounded-xl text-[24px] leading-7 font-bold";
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <button
        type="button"
        aria-label={decreaseLabel}
        onClick={onDecrease}
        className={cn(btn, "border-[1.5px] border-border")}
      >
        −
      </button>
      <div className="min-w-12 text-center font-mono text-lead leading-7 font-bold">
        {value}
      </div>
      <button
        type="button"
        aria-label={increaseLabel}
        onClick={onIncrease}
        className={cn(btn, "bg-foreground text-background")}
      >
        +
      </button>
    </div>
  );
}
