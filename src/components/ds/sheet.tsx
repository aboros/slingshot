"use client";

import { useEffect, useId, useRef } from "react";

/** Bottom sheet on a native <dialog>: focus trap and Escape come for free. */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mt-auto max-h-[85vh] w-full max-w-none overflow-auto rounded-t-lg bg-background p-0 text-foreground backdrop:bg-scrim"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-8">
        <h2 id={titleId} className="text-lead font-bold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
