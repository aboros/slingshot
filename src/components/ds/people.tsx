import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * One entered shooter inside a category accordion: name, country and a badge
 * slot on the left, the Remove button (`action`) on the right. 48px at least.
 */
export function EntryRow({
  name,
  country,
  badge,
  action,
  className,
}: {
  name: React.ReactNode;
  country?: React.ReactNode;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <li
      className={cn(
        "flex min-h-touch items-center justify-between gap-3",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-body">
        <span className="font-semibold">{name}</span>
        {country && (
          <span className="text-label text-muted-foreground">{country}</span>
        )}
        {badge}
      </span>
      {action}
    </li>
  );
}

/**
 * A result of the player search: name, country, badge, history and private
 * note, with the Add button (`action`) on the right. `state="entered"` is the
 * quiet already-entered look (`action` then holds the "Entered" text);
 * `state="active"` is the keyboard-highlighted result. Takes the `role` and
 * `aria-*` props of a listbox option.
 */
export function PlayerResultRow({
  name,
  country,
  badge,
  history,
  note,
  action,
  state = "default",
  className,
  ...props
}: Omit<React.ComponentProps<"li">, "children"> & {
  name: React.ReactNode;
  country?: React.ReactNode;
  badge?: React.ReactNode;
  history?: React.ReactNode;
  note?: React.ReactNode;
  action?: React.ReactNode;
  state?: "default" | "active" | "entered";
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-2xl p-3.5",
        state === "entered" && "bg-surface",
        state === "active" && "border-2 border-hit",
        state === "default" && "border-[1.5px] border-border",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[18px] leading-[22px] font-semibold">{name}</span>
        <span className="flex flex-wrap items-center gap-2 text-label leading-[18px] text-muted-foreground">
          {country && <span>{country}</span>}
          {badge}
          {history && <span>{history}</span>}
        </span>
        {note && <span className="text-label leading-[18px]">{note}</span>}
      </div>
      {action}
    </li>
  );
}
