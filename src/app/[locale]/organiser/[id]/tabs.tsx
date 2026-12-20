"use client";

import { ChipLink } from "@/components/ds";
import { usePathname } from "@/i18n/navigation";

/** Section tabs of one tournament. A client component only to know the current path. */
export function OrganiserTabs({
  id,
  label,
  items,
}: {
  id: string;
  label: string;
  items: { path: string; label: string }[];
}) {
  const pathname = usePathname();
  const base = `/organiser/${id}`;
  return (
    <nav
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
    >
      {items.map((i) => {
        const href = `${base}${i.path}`;
        const selected =
          i.path === "" ? pathname === base : pathname.startsWith(href);
        return (
          <ChipLink key={i.path} href={href} selected={selected}>
            {i.label}
          </ChipLink>
        );
      })}
    </nav>
  );
}
