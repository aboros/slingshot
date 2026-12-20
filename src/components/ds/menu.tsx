"use client";

import { useEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { CrossIcon } from "./icons";
import { cn } from "@/lib/utils";

/**
 * Right-hand side sheet on a native modal <dialog>: focus trap, Escape and
 * focus return come from the platform. Scroll of the page is locked while
 * open. The parent owns `open`; `onClose` fires for the close button, the
 * scrim, Escape and a tap on any link inside.
 */
export function SideMenu({
  id,
  open,
  onClose,
  title,
  closeLabel,
  navLabel,
  footer,
  children,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  navLabel: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="side-sheet m-0 ml-auto h-dvh max-h-none w-3/4 max-w-sm overflow-hidden bg-background p-0 text-foreground shadow-xl backdrop:bg-scrim"
    >
      <div
        className="flex h-full flex-col"
        // A link tap or a submitted footer form (Sign out) closes the sheet,
        // also when the route does not change.
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) onClose();
        }}
        onSubmit={onClose}
      >
        <div className="flex items-center gap-2 border-b border-border py-2 pr-2 pl-4">
          <h2 id={`${id}-title`} className="flex-1 text-lead font-bold">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="flex size-12 items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
          >
            <CrossIcon className="size-[22px]" strokeWidth={2.2} />
          </button>
        </div>
        <nav
          aria-label={navLabel}
          className="flex flex-1 flex-col overflow-y-auto py-2"
        >
          {children}
        </nav>
        {footer ? (
          <div className="border-t border-border p-4">{footer}</div>
        ) : null}
      </div>
    </dialog>
  );
}

/** One 56px row of the side menu; `active` marks the current page. */
export function MenuItem({
  href,
  active,
  children,
}: {
  href: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-primary items-center border-l-4 px-4 text-body font-medium focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none focus-visible:ring-inset",
        active
          ? "border-brand bg-brand-soft font-bold text-brand"
          : "border-transparent",
      )}
    >
      {children}
    </Link>
  );
}

/** Divider plus small group heading inside the side menu. */
export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 border-t border-border px-4 pt-4 pb-1 text-label font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </div>
  );
}
