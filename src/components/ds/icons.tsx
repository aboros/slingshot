import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

// Stroke icons from the Paper file. They inherit the text colour.
function Icon({
  d,
  className,
  ...props
}: { d: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("size-6 shrink-0", className)}
      {...props}
    >
      <path d={d} />
    </svg>
  );
}

export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M5 12.5l4.5 4.5L19 7" {...p} />
);
export const CrossIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M6 6l12 12M18 6L6 18" {...p} />
);
export const PlusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M12 5v14M5 12h14" {...p} />
);
export const ChevronLeftIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M15 5l-7 7 7 7" {...p} />
);
export const ChevronRightIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M9 6l6 6-6 6" {...p} />
);
export const ChevronDownIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M6 9l6 6 6-6" {...p} />
);
export const ChevronUpIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M6 15l6-6 6 6" {...p} />
);
export const MenuIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M4 7h16M4 12h16M4 17h16" {...p} />
);
export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4" {...p} />
);
export const FilterIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M4 6h16M7 12h10M10 18h4" {...p} />
);
export const InfoIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M12 11v6M12 7.5v.01M12 3a9 9 0 100 18 9 9 0 000-18z" {...p} />
);
export const AlertIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M12 4l9 16H3L12 4zM12 10v4M12 17v.01" {...p} />
);
export const ChartIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon d="M4 16l6-6 4 4 6-7" {...p} />
);
