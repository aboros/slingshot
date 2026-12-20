"use client";

import type { ComponentProps } from "react";
import { createNavigation } from "next-intl/navigation";
import { LinkPendingReporter } from "@/components/nav-progress";
import { routing } from "./routing";

const { Link: BaseLink } = createNavigation(routing);

/**
 * Locale-aware Link that also reports its pending state, so the progress bar
 * under the site header shows while a navigation is in flight.
 */
export function Link({ children, ...props }: ComponentProps<typeof BaseLink>) {
  return (
    <BaseLink {...props}>
      {children}
      <LinkPendingReporter />
    </BaseLink>
  );
}
