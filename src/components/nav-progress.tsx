"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useLinkStatus } from "next/link";
import { ProgressBar } from "@/components/ds/progress-bar";

// Links report their pending state here (see `Link` in src/i18n/navigation.tsx);
// the bar under the site header shows while at least one navigation is pending.
const pendingIds = new Set<number>();
const listeners = new Set<() => void>();
let nextId = 0;
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Rendered inside every Link. Renders nothing; only reports `pending`. */
export function LinkPendingReporter() {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    const id = nextId++;
    pendingIds.add(id);
    emit();
    return () => {
      pendingIds.delete(id);
      emit();
    };
  }, [pending]);
  return null;
}

export function NavProgress({ label }: { label: string }) {
  const active = useSyncExternalStore(
    subscribe,
    () => pendingIds.size > 0,
    () => false,
  );
  if (!active) return null;
  return (
    <ProgressBar
      label={label}
      className="absolute inset-x-0 bottom-0 bg-transparent"
    />
  );
}
