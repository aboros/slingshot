import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

// Locale-aware wrappers around the Next.js navigation APIs. `Link` is our own
// wrapper (src/i18n/link.tsx) that also drives the navigation progress bar.
export { Link } from "./link";
export const { redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
