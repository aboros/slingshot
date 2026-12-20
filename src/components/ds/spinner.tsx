import { cn } from "@/lib/utils";

/**
 * Rotating ring (Paper "Spinner"). Decorative by default (`aria-hidden`); pass
 * `label` (already translated) to make it a status region of its own. It is
 * static under `prefers-reduced-motion`. Colour is the brand colour unless the
 * caller sets a text colour (inside a Button it uses `text-current`).
 */
export function Spinner({
  size = 24,
  label,
  className,
}: {
  size?: number;
  label?: string;
  className?: string;
}) {
  const sw = Math.max(2, Math.round(size / 8));
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const svg = (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      aria-hidden="true"
      className={cn(
        "shrink-0 animate-spin text-brand motion-reduce:animate-none",
        className,
      )}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke="currentColor"
        strokeWidth={sw}
        strokeLinecap="round"
        strokeDasharray={`${c * 0.7} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
  if (!label) return svg;
  return (
    <span role="status" className="inline-flex">
      {svg}
      <span className="sr-only">{label}</span>
    </span>
  );
}
