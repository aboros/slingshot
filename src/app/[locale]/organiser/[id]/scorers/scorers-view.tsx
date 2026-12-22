"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronLeftIcon,
  FullScreenSheet,
  Notice,
  useStatusMessage,
} from "@/components/ds";
import { Button, buttonVariants } from "@/components/ui/button";
import { normalizeName } from "@/lib/name-search";
import { Link, usePathname } from "@/i18n/navigation";
import {
  addScorerAction,
  addScorerByEmailAction,
  loadScorerCandidates,
  removeScorerAction,
  type ScorerResult,
  type ScorerRow,
} from "../../actions";
import { ScorerPicker, type PreparedCandidate } from "./scorer-picker";
import { ScorerEmailForm } from "./scorer-email-form";

type Message = { tone: "ok" | "error"; text: string };

const SUCCESS = new Set(["scorerAdded", "scorerRemoved"]);

/**
 * The assigned scorers and the Add scorer sheet. It works like the Add player
 * sheet (`entries/entries-view.tsx`): opening and closing is a state change
 * that the URL follows through the History API, writes show at once and are
 * undone if the server refuses, and the names to search are loaded once.
 */
export function ScorersView({
  tournamentId,
  tournamentName,
  ownerId,
  scorers: initialScorers,
  initialOpen,
}: {
  tournamentId: string;
  tournamentName: string;
  ownerId: string;
  scorers: ScorerRow[];
  initialOpen: boolean;
}) {
  const t = useTranslations("Organiser");
  const locale = useLocale();
  const pathname = usePathname();
  const { show } = useStatusMessage();

  const [open, setOpen] = useState(initialOpen);
  // The search text, and whether the "add by email" view is shown (with the
  // number of matches it was reached from, for the back link).
  const [query, setQuery] = useState("");
  const [byEmail, setByEmail] = useState<{ matches: number } | null>(null);
  const [scorers, setScorers] = useState(initialScorers);
  // Rows the server has not confirmed yet.
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<Message | null>(null);
  const [candidates, setCandidates] = useState<PreparedCandidate[] | null>(
    null,
  );
  const [loadFailed, setLoadFailed] = useState(false);
  // True once this screen pushed a history entry for the sheet.
  const pushed = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const request = useRef<Promise<void> | null>(null);

  const regionNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "region" }),
    [locale],
  );
  const countryName = useCallback(
    (code: string | null) => (code ? (regionNames.of(code) ?? code) : null),
    [regionNames],
  );

  const resultText = (code: string) =>
    t.has(`results.${code}`) ? t(`results.${code}`) : t("results.error");

  const ensureCandidates = useCallback(() => {
    if (request.current) return;
    request.current = loadScorerCandidates()
      .then((list) => {
        setCandidates(list.map((c) => ({ ...c, key: normalizeName(c.name) })));
        setLoadFailed(false);
      })
      .catch(() => {
        request.current = null;
        setLoadFailed(true);
      });
  }, []);
  useEffect(() => {
    // A moment after first paint, so the screen is not delayed by it.
    const id = window.setTimeout(ensureCandidates, 150);
    return () => window.clearTimeout(id);
  }, [ensureCandidates]);

  const reset = useCallback(() => {
    setMessage(null);
    setQuery("");
    setByEmail(null);
  }, []);

  // Sheet state follows the History API (Back, Forward, links).
  useEffect(() => {
    function onPop() {
      const add = new URLSearchParams(window.location.search).get("add");
      if (add === "scorer") {
        pushed.current = true;
        reset();
        setOpen(true);
        ensureCandidates();
      } else {
        setOpen(false);
      }
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [ensureCandidates, reset]);

  // Focus goes back to the button that opened the sheet.
  useEffect(() => {
    if (!open) opener.current?.focus();
  }, [open]);

  function openSheet(trigger: HTMLElement) {
    opener.current = trigger;
    reset();
    setOpen(true);
    window.history.pushState(
      null,
      "",
      `${window.location.pathname}?add=scorer`,
    );
    pushed.current = true;
    ensureCandidates();
  }

  function closeSheet() {
    setOpen(false);
    reset();
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }

  const setRowPending = (userId: string, on: boolean) =>
    setPending((set) => {
      const next = new Set(set);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });
  const without = (userId: string) => (list: ScorerRow[]) =>
    list.filter((s) => s.userId !== userId);

  function finish(result: ScorerResult, inSheet: boolean) {
    const ok = SUCCESS.has(result.code);
    if (inSheet)
      setMessage({ tone: ok ? "ok" : "error", text: resultText(result.code) });
    else
      show({
        tone: ok ? "success" : "error",
        message: resultText(result.code),
      });
  }

  async function add(candidate: PreparedCandidate) {
    const { userId, name } = candidate;
    setScorers((list) => [...list, { userId, name }]);
    setRowPending(userId, true);
    const result = await addScorerAction({ tournamentId, userId });
    setRowPending(userId, false);
    if (result.code !== "scorerAdded") setScorers(without(userId));
    finish(result, true);
  }

  async function addByEmail(email: string) {
    const result = await addScorerByEmailAction({ tournamentId, email });
    const added = result.scorer;
    if (added) {
      setScorers((list) => [...without(added.userId)(list), added]);
      // Back to an empty search, ready for the next person.
      setQuery("");
      setByEmail(null);
    }
    finish(result, true);
    return Boolean(added);
  }

  async function remove(scorer: ScorerRow) {
    setScorers(without(scorer.userId));
    const result = await removeScorerAction({
      tournamentId,
      userId: scorer.userId,
    });
    if (result.code !== "scorerRemoved")
      setScorers((list) => [...without(scorer.userId)(list), scorer]);
    finish(result, false);
  }

  const assigned = useMemo(
    () => new Set(scorers.map((s) => s.userId)),
    [scorers],
  );

  const emailForm = (focus: boolean) => (
    <ScorerEmailForm
      // Only a search that looks like an address is worth carrying over.
      initialEmail={query.includes("@") ? query.trim() : ""}
      autoFocus={focus}
      onAdd={addByEmail}
    />
  );

  return (
    <>
      <div inert={open} className="flex flex-col gap-5">
        <p className="text-label text-muted-foreground">{t("scorersHint")}</p>

        <section className="flex flex-col gap-3">
          <h2 className="text-lead font-bold">{t("scorers")}</h2>
          {scorers.length === 0 ? (
            <p className="text-body text-muted-foreground">{t("noScorers")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {scorers.map((s) => (
                <li
                  key={s.userId}
                  className="flex min-h-hit items-center justify-between gap-3 rounded-lg border-[1.5px] p-4"
                >
                  <span className="text-[18px] font-semibold">
                    {s.name ?? t("noProfile")}
                  </span>
                  <Button
                    variant="danger-outline"
                    size="touch"
                    disabled={pending.has(s.userId)}
                    onClick={() => remove(s)}
                  >
                    {t("removeScorer")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={{ pathname, query: { add: "scorer" } }}
            prefetch={false}
            onClick={(e: React.MouseEvent<HTMLAnchorElement>) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey)
                return;
              e.preventDefault();
              openSheet(e.currentTarget);
            }}
            className={buttonVariants({ size: "touch", className: "w-full" })}
          >
            {t("addScorer")}
          </Link>
        </section>
      </div>

      {open && (
        <FullScreenSheet
          title={byEmail ? t("addByEmailTitle") : t("addScorer")}
          subtitle={tournamentName}
          closeHref={pathname}
          onClose={closeSheet}
          closeLabel={t("sheetClose")}
          backLabel={t("sheetBack")}
        >
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          {byEmail ? (
            <>
              <button
                type="button"
                onClick={() => setByEmail(null)}
                className="flex min-h-touch items-center gap-2 self-start text-body font-semibold text-brand"
              >
                <ChevronLeftIcon className="size-5" />
                {t("backToMatches", {
                  n: byEmail.matches,
                  query: query.trim(),
                })}
              </button>
              {emailForm(true)}
            </>
          ) : (
            <ScorerPicker
              candidates={candidates}
              loadFailed={loadFailed}
              assigned={assigned}
              ownerId={ownerId}
              countryName={countryName}
              query={query}
              onQueryChange={setQuery}
              onAdd={add}
              onByEmail={(matches) => setByEmail({ matches })}
              noMatch={emailForm(false)}
            />
          )}
        </FullScreenSheet>
      )}
    </>
  );
}
