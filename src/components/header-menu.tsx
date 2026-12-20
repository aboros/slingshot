"use client";

import { useId, useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { MenuIcon, MenuItem, MenuLabel, SideMenu } from "@/components/ds";

export type MenuLink = { href: string; label: string };

/**
 * Hamburger button plus the side sheet. SiteHeader (server) decides which
 * links a viewer sees and passes them in, with the footer already rendered.
 */
export function HeaderMenu({
  links,
  adminLinks,
  adminLabel,
  title,
  closeLabel,
  navLabel,
  footer,
}: {
  links: MenuLink[];
  adminLinks: MenuLink[];
  adminLabel: string;
  title: string;
  closeLabel: string;
  navLabel: string;
  footer: React.ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // Close when the route changes (the sheet is part of the persistent layout).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }
  const active = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  return (
    <>
      <button
        type="button"
        aria-label={title}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex h-touch w-12 items-center justify-center rounded-xl border-[1.5px] border-border"
      >
        <MenuIcon className="size-[22px]" strokeWidth={2.2} />
      </button>
      <SideMenu
        id={id}
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        closeLabel={closeLabel}
        navLabel={navLabel}
        footer={footer}
      >
        {links.map((l) => (
          <MenuItem key={l.href} href={l.href} active={active(l.href)}>
            {l.label}
          </MenuItem>
        ))}
        {adminLinks.length > 0 && (
          <>
            <MenuLabel>{adminLabel}</MenuLabel>
            {adminLinks.map((l) => (
              <MenuItem key={l.href} href={l.href} active={active(l.href)}>
                {l.label}
              </MenuItem>
            ))}
          </>
        )}
      </SideMenu>
    </>
  );
}
