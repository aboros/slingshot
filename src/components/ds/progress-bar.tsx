import { cn } from "@/lib/utils";

/**
 * Thin bar (Paper "ProgressBar"). With `value` (0 to 100) it is a determinate
 * progress bar; without it, it is indeterminate and grows slowly towards 85%
 * (`progress-grow` in globals.css; static under `prefers-reduced-motion`),
 * which is how the navigation bar under the site header uses it.
 */
export function ProgressBar({
  value,
  label,
  className,
}: {
  value?: number;
  /** Accessible name, already translated */
  label: string;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={cn("h-1 shrink-0 self-stretch bg-surface", className)}
    >
      <div
        className={cn(
          "h-full rounded-r-pill bg-brand",
          value === undefined && "progress-grow",
        )}
        style={value === undefined ? undefined : { width: `${value}%` }}
      />
    </div>
  );
}
