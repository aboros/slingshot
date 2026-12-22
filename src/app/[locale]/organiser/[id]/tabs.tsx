"use client";

import { useEffect, useRef } from "react";
import { ChevronDownIcon, ChipLink, chipClass } from "@/components/ds";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type Item = { path: string; label: string };

/**
 * Sections of one tournament: the Status chip and an Edit drop button holding
 * the rest. The button takes the name of the section you are on. A client
 * component to know the current path and to close the menu.
 */
export function OrganiserTabs({
  id,
  label,
  statusLabel,
  editLabel,
  groups,
}: {
  id: string;
  label: string;
  statusLabel: string;
  editLabel: string;
  /** Menu entries; a divider separates the groups. */
  groups: Item[][];
}) {
  const pathname = usePathname();
  const base = `/organiser/${id}`;
  const current = groups
    .flat()
    .find((i) => pathname.startsWith(`${base}${i.path}`));
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");

  // Listening all the time: the `toggle` event arrives too late for a quick Escape.
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) close();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || !ref.current?.open) return;
      close();
      ref.current.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <nav aria-label={label} className="flex gap-2">
      <ChipLink href={base} selected={pathname === base}>
        {statusLabel}
      </ChipLink>
      <details ref={ref} className="relative">
        <summary
          className={cn(
            chipClass(!!current),
            "cursor-pointer list-none gap-2 px-5 [&::-webkit-details-marker]:hidden",
          )}
        >
          {current?.label ?? editLabel}
          <ChevronDownIcon className="size-4" />
        </summary>
        <div className="absolute top-full left-0 z-20 mt-2 flex w-55 flex-col rounded-lg border-[1.5px] border-border bg-background p-1.5 shadow-lg">
          {groups.map((items, n) => (
            <ul
              key={n}
              className={cn(
                "flex flex-col",
                n > 0 && "mt-1.5 border-t border-border pt-1.5",
              )}
            >
              {items.map((i) => (
                <li key={i.path}>
                  <Link
                    href={`${base}${i.path}`}
                    aria-current={current === i ? "page" : undefined}
                    onClick={close}
                    className={cn(
                      "flex h-touch items-center rounded-md px-3.5 text-body font-medium",
                      current === i && "bg-surface font-bold",
                    )}
                  >
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </details>
    </nav>
  );
}
