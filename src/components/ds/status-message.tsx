"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon } from "./icons";

export type StatusTone = "success" | "error" | "warning" | "info";

/** How long a message stays, and the exit animation length (keep in step with globals.css). */
export const STATUS_DURATION_MS = 5000;
export const STATUS_EXIT_MS = 200;

const tones = {
  success: {
    box: "bg-hit-soft text-hit-text border-hit",
    line: "bg-hit",
    Icon: CheckIcon,
  },
  error: {
    box: "bg-miss-soft text-miss border-miss",
    line: "bg-miss",
    Icon: CrossIcon,
  },
  warning: {
    box: "bg-warn-soft text-warn-text border-warn",
    line: "bg-warn",
    Icon: AlertIcon,
  },
  info: {
    box: "bg-brand-soft text-foreground border-brand",
    line: "bg-brand",
    Icon: InfoIcon,
  },
} as const;

/**
 * The message itself: edge to edge, only a bottom border. `progress` (0-100)
 * draws the timer line statically (preview page); the live slot animates it.
 */
export function StatusMessage({
  message,
  tone = "info",
  progress,
  closeLabel,
  onClose,
  paused,
  leaving,
  className,
  ...rest
}: {
  message: React.ReactNode;
  tone?: StatusTone;
  progress?: number;
  closeLabel: string;
  onClose?: () => void;
  paused?: boolean;
  leaving?: boolean;
  className?: string;
} & Omit<React.ComponentProps<"div">, "children">) {
  const { box, line, Icon } = tones[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-tone={tone}
      className={cn(
        "relative flex items-center gap-3 border-b-[1.5px] pl-4",
        box,
        className,
      )}
      {...rest}
    >
      <Icon />
      <p className="min-w-0 flex-1 py-3 text-body font-semibold">{message}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="grid h-touch w-touch shrink-0 place-items-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <CrossIcon className="size-5" />
      </button>
      <span
        aria-hidden="true"
        data-timer
        data-paused={paused ? "true" : undefined}
        data-leaving={leaving ? "true" : undefined}
        className={cn(
          "absolute inset-x-0 bottom-0 h-[3px] origin-left",
          line,
          progress === undefined && "status-timer",
        )}
        style={
          progress === undefined
            ? undefined
            : { width: `${Math.max(0, Math.min(100, progress))}%` }
        }
      />
    </div>
  );
}

type Shown = { id: number; tone: StatusTone; message: string };
type Ctx = {
  show: (m: { tone: StatusTone; message: string }) => void;
  dismiss: () => void;
  current: Shown | null;
  leaving: boolean;
  paused: boolean;
  setPaused: (p: boolean) => void;
};
const StatusContext = createContext<Ctx | null>(null);

/** Show a status message from any client component: `show({ tone, message })`. */
export function useStatusMessage() {
  const ctx = useContext(StatusContext);
  if (!ctx) throw new Error("useStatusMessage needs a StatusMessageProvider");
  return { show: ctx.show, dismiss: ctx.dismiss };
}

/** Holds the one current message. Mount `StatusMessageSlot` once, right under the site header. */
export function StatusMessageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [current, setCurrent] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [paused, setPausedState] = useState(false);
  const idRef = useRef(0);
  const remaining = useRef(STATUS_DURATION_MS);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const removal = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearTimers = () => {
    clearTimeout(timer.current);
    clearTimeout(removal.current);
  };

  const dismiss = useCallback(() => {
    clearTimeout(timer.current);
    setLeaving(true);
    clearTimeout(removal.current);
    removal.current = setTimeout(() => {
      setCurrent(null);
      setLeaving(false);
      setPausedState(false);
    }, STATUS_EXIT_MS);
  }, []);

  const arm = useCallback(
    (ms: number) => {
      clearTimeout(timer.current);
      remaining.current = ms;
      startedAt.current = Date.now();
      timer.current = setTimeout(dismiss, ms);
    },
    [dismiss],
  );

  const show = useCallback(
    (m: { tone: StatusTone; message: string }) => {
      clearTimers();
      idRef.current += 1;
      setLeaving(false);
      setPausedState(false);
      setCurrent({ id: idRef.current, ...m });
      arm(STATUS_DURATION_MS);
    },
    [arm],
  );

  const setPaused = useCallback(
    (p: boolean) => {
      setPausedState((was) => {
        if (was === p) return was;
        return p;
      });
      if (p) {
        clearTimeout(timer.current);
        remaining.current -= Date.now() - startedAt.current;
      } else if (remaining.current > 0) {
        arm(remaining.current);
      }
    },
    [arm],
  );

  useEffect(() => () => clearTimers(), []);

  const value = useMemo(
    () => ({ show, dismiss, current, leaving, paused, setPaused }),
    [show, dismiss, current, leaving, paused, setPaused],
  );
  return (
    <StatusContext.Provider value={value}>{children}</StatusContext.Provider>
  );
}

/** The one place messages appear: in page flow, between header and content. */
export function StatusMessageSlot() {
  const ctx = useContext(StatusContext);
  const t = useTranslations("Nav");
  const lastFocus = useRef<HTMLElement | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Remember where focus was, so closing the message can put it back.
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target;
      if (el instanceof HTMLElement && !box.current?.contains(el)) {
        lastFocus.current = el;
      }
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);

  if (!ctx || !ctx.current) return null;
  const { current, leaving, paused, dismiss, setPaused } = ctx;

  function close() {
    if (box.current?.contains(document.activeElement)) {
      const back = lastFocus.current;
      if (back && back.isConnected) back.focus();
      else (document.activeElement as HTMLElement | null)?.blur();
    }
    dismiss();
  }

  return (
    <div
      ref={box}
      data-status-slot
      data-state={leaving ? "leaving" : "entering"}
      className="status-slot grid"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
    >
      <div className="min-h-0 overflow-hidden">
        <StatusMessage
          key={current.id}
          message={current.message}
          tone={current.tone}
          closeLabel={t("close")}
          onClose={close}
          paused={paused}
          leaving={leaving}
        />
      </div>
    </div>
  );
}

/**
 * For server pages that read `?result=<code>`: shows the message once, then
 * removes `result` from the URL so a reload or back navigation does not repeat it.
 */
export function ResultFlash({
  tone,
  message,
}: {
  tone: StatusTone;
  message: string;
}) {
  const { show } = useStatusMessage();
  useEffect(() => {
    show({ tone, message });
    const url = new URL(window.location.href);
    if (url.searchParams.has("result")) {
      url.searchParams.delete("result");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [show, tone, message]);
  return null;
}
