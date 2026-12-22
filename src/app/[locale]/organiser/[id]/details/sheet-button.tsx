"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ds";
import { Button } from "@/components/ui/button";

/** A button that opens its form in a bottom sheet. */
export function SheetButton({
  label,
  title,
  cancelLabel,
  variant,
  children,
}: {
  label: string;
  title: string;
  cancelLabel: string;
  variant: "outline" | "danger-outline";
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="md"
        className="flex-1"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title}>
        {children}
        <Button
          type="button"
          variant="ghost"
          size="touch"
          onClick={() => setOpen(false)}
        >
          {cancelLabel}
        </Button>
      </BottomSheet>
    </>
  );
}
