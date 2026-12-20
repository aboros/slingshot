import { cn } from "@/lib/utils";

/**
 * Placeholder shapes (Paper "Skeleton", "SkeletonRow", "SkeletonCard"). They
 * pulse between 55% and 100% opacity (`skeleton-pulse` in globals.css, off under
 * `prefers-reduced-motion`) and carry no text. Wrap a whole loading screen in
 * `LoadingRegion` so it is announced once.
 */
export function Skeleton({
  shape = "line",
  width = 160,
  height = 16,
  grow = false,
  className,
}: {
  /** line is a text line, block a card or image area, circle an avatar (height is ignored) */
  shape?: "line" | "block" | "circle";
  width?: number;
  height?: number;
  /** Fill the width of the row or column instead of using `width` */
  grow?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "skeleton-pulse shrink-0 bg-border",
        shape === "circle"
          ? "rounded-pill"
          : shape === "block"
            ? "rounded-xl"
            : "rounded-sm",
        grow && "flex-1 self-stretch",
        className,
      )}
      style={{
        width: grow ? undefined : width,
        height: shape === "circle" ? width : height,
      }}
    />
  );
}

export function SkeletonRow({
  showPoints = true,
  className,
}: {
  /** Trailing score column, as in the leaderboard and shooter lists */
  showPoints?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-[76px] shrink-0 items-center gap-3 border-b border-border px-4",
        className,
      )}
    >
      <div className="w-10 shrink-0">
        <Skeleton width={24} height={28} />
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton width={160} height={18} />
        <Skeleton width={96} height={14} />
      </div>
      {showPoints && <Skeleton width={48} height={26} />}
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col gap-3 rounded-lg border-[1.5px] border-border p-4",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <Skeleton width={64} height={22} />
        <Skeleton width={80} height={14} />
      </div>
      <Skeleton width={200} height={24} />
      <Skeleton width={150} height={18} />
    </div>
  );
}

/**
 * A loading screen or section: `role="status"`, `aria-busy` and a screen-reader
 * only label (already translated by the caller).
 */
export function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
