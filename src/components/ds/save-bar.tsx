"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { AlertIcon, CheckIcon, InfoIcon } from "./icons";

export const SAVED_VISIBLE_MS = 2000;

/**
 * Save bar (#53): pinned to the bottom edge, slides in while a form has
 * unsaved changes. Must be rendered inside the `<form>` it saves (the Save
 * button is a submit button and `useFormStatus` drives the saving state).
 * `message` replaces the default "Unsaved changes" text (for example
 * "2 users changed"). `error` keeps the bar open with the error text.
 * `savedSignal` changes (any new value) after a successful save and shows
 * "Saved" for about 2 s before the bar slides away.
 */
export function SaveBar({
  dirty,
  message,
  error,
  savedSignal,
  onDiscard,
  saveDisabled,
}: {
  dirty: boolean;
  message?: string;
  error?: string | null;
  savedSignal?: unknown;
  onDiscard: () => void;
  saveDisabled?: boolean;
}) {
  const t = useTranslations("SaveBar");
  const { pending } = useFormStatus();
  const [saved, setSaved] = useState(false);
  const lastSignal = useRef(savedSignal);
  useEffect(() => {
    if (savedSignal === lastSignal.current) return;
    lastSignal.current = savedSignal;
    if (savedSignal === undefined || savedSignal === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(true);
    const id = setTimeout(() => setSaved(false), SAVED_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [savedSignal]);

  const showSaved = saved && !dirty && !error;
  const visible = dirty || !!error || showSaved || pending;
  const tone = error ? "error" : showSaved ? "saved" : "info";
  const text = error
    ? error
    : showSaved
      ? t("saved")
      : pending
        ? t("saving")
        : (message ?? t("unsaved"));

  return (
    <div
      data-testid="save-bar"
      data-state={visible ? (pending ? "saving" : tone) : "hidden"}
      inert={!visible}
      aria-hidden={!visible}
      className={cn(
        "save-bar fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-border bg-background px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]",
        visible ? "translate-y-0" : "translate-y-full",
      )}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p
          role={error ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2.5 text-body font-semibold",
            tone === "error" && "text-miss",
            tone === "saved" && "text-hit-text",
          )}
        >
          {tone === "error" ? (
            <AlertIcon className="size-6 shrink-0" />
          ) : tone === "saved" ? (
            <CheckIcon className="size-6 shrink-0" />
          ) : (
            <InfoIcon className="size-6 shrink-0" />
          )}
          {visible ? text : ""}
        </p>
        {!showSaved && (
          <div className="flex gap-3 md:min-w-96">
            <Button
              type="button"
              variant="outline"
              size="primary"
              className="flex-1"
              disabled={pending}
              onClick={onDiscard}
            >
              {t("discard")}
            </Button>
            <SubmitButton
              size="primary"
              className="flex-1"
              disabled={saveDisabled}
            >
              {t("save")}
            </SubmitButton>
          </div>
        )}
      </div>
    </div>
  );
}

const CONTROLS = "input, select, textarea";

function isChanged(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
) {
  if (el instanceof HTMLInputElement) {
    if (el.type === "checkbox" || el.type === "radio") {
      return el.checked !== el.defaultChecked;
    }
    if (el.type === "hidden" || el.type === "file" || el.type === "submit") {
      return false;
    }
    return el.value !== el.defaultValue;
  }
  if (el instanceof HTMLSelectElement) {
    return Array.from(el.options).some((o) => o.selected !== o.defaultSelected);
  }
  return el.value !== el.defaultValue;
}

/**
 * A `<form>` with the save bar. Dirty state is read from the fields
 * themselves (current value against its `defaultValue`), so it stays right
 * after a save re-renders the form with fresh defaults. Changed fields get
 * `data-changed` (info border and ring, plus a "Changed" tag on a `Field`);
 * a changed `[data-unit]` ancestor (a user card) gets it too and is counted
 * for `unitsMessage` ("{count} users changed").
 * Server Action forms that redirect need nothing else; for
 * `useActionState` forms pass `error` and `savedSignal`.
 */
export function DirtyForm({
  action,
  className,
  children,
  unitsMessage,
  error,
  savedSignal,
  extraDirty,
  onDiscard,
  saveDisabled,
  ...rest
}: Omit<React.ComponentProps<"form">, "onReset"> & {
  unitsMessage?: string;
  error?: string | null;
  savedSignal?: unknown;
  /** Changes held outside the DOM fields (for example an uploaded photo). */
  extraDirty?: boolean;
  /** Also revert state held outside the DOM fields. */
  onDiscard?: () => void;
  saveDisabled?: boolean;
}) {
  const t = useTranslations("SaveBar");
  const ref = useRef<HTMLFormElement>(null);
  const [fieldsDirty, setFieldsDirty] = useState(false);
  const [units, setUnits] = useState(0);

  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    function refresh() {
      if (!form) return;
      const unitSet = new Set<Element>();
      let any = false;
      form.querySelectorAll<HTMLInputElement>(CONTROLS).forEach((el) => {
        const changed = isChanged(el);
        any ||= changed;
        const mark = (node: Element | null) => {
          if (!node) return;
          if (changed) node.setAttribute("data-changed", "");
          else node.removeAttribute("data-changed");
        };
        if (el.type === "hidden") return;
        const isCheck = el.type === "checkbox" || el.type === "radio";
        if (!isCheck) mark(el);
        // A radio group is one field: only recompute from its own inputs.
        const wrapper = isCheck
          ? el.closest("label")
          : el.closest("[data-field]");
        if (isCheck) mark(wrapper);
        else if (wrapper) {
          const inside = wrapper.querySelectorAll<HTMLInputElement>(CONTROLS);
          const wrapChanged = Array.from(inside).some(
            (c) => c.type !== "hidden" && isChanged(c),
          );
          if (wrapChanged) wrapper.setAttribute("data-changed", "");
          else wrapper.removeAttribute("data-changed");
        }
        const unit = el.closest("[data-unit]");
        if (unit && changed) unitSet.add(unit);
      });
      form.querySelectorAll("[data-unit]").forEach((u) => {
        if (unitSet.has(u)) u.setAttribute("data-changed", "");
        else u.removeAttribute("data-changed");
      });
      setFieldsDirty(any);
      setUnits(unitSet.size);
    }
    const later = () => setTimeout(refresh, 0);
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    form.addEventListener("reset", later);
    // A save re-renders the form with new defaults.
    const observer = new MutationObserver(later);
    observer.observe(form, {
      attributes: true,
      subtree: true,
      attributeFilter: ["value", "checked", "selected"],
    });
    refresh();
    return () => {
      form.removeEventListener("input", refresh);
      form.removeEventListener("change", refresh);
      form.removeEventListener("reset", later);
      observer.disconnect();
    };
  }, []);

  const dirty = fieldsDirty || !!extraDirty;
  const message =
    unitsMessage && units > 0
      ? unitsMessage.replace("{count}", String(units))
      : undefined;

  return (
    <form
      ref={ref}
      action={action}
      className={cn(dirty && "pb-32", className)}
      style={
        {
          "--changed-label": JSON.stringify(t("changed")),
        } as React.CSSProperties
      }
      {...rest}
    >
      {children}
      <SaveBar
        dirty={dirty}
        message={message}
        error={error}
        savedSignal={savedSignal}
        saveDisabled={saveDisabled}
        onDiscard={() => {
          ref.current?.reset();
          onDiscard?.();
        }}
      />
    </form>
  );
}
