"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Notice,
  PlayerResultRow,
  PlusIcon,
  SearchField,
} from "@/components/ds";
import { Button } from "@/components/ui/button";
import { matchesPrepared, queryWords } from "@/lib/name-search";
import {
  playerDetails,
  type PlayerDetail,
  type ScorerCandidate,
} from "../../actions";

/** A candidate with the normalised name the search runs on. */
export type PreparedCandidate = ScorerCandidate & { key: string };

const MAX_RESULTS = 8;

/**
 * Search view of the Add scorer sheet, the counterpart of `PlayerPicker`:
 * filters while typing, arrow keys move and Enter assigns. Past tournaments
 * (to tell namesakes apart) are fetched only for the results on screen.
 */
export function ScorerPicker({
  candidates,
  loadFailed,
  assigned,
  ownerId,
  countryName,
  query,
  onQueryChange,
  onAdd,
  onByEmail,
  noMatch,
}: {
  /** null until the names are loaded */
  candidates: PreparedCandidate[] | null;
  loadFailed: boolean;
  /** User ids already assigned */
  assigned: Set<string>;
  /** The tournament's owner, who can always score */
  ownerId: string;
  countryName: (code: string | null) => string | null;
  query: string;
  onQueryChange: (query: string) => void;
  onAdd: (candidate: PreparedCandidate) => void;
  /** "Add by email" from the results; gets the number of matches */
  onByEmail: (matches: number) => void;
  /** Shown under the search when nothing matches (the email form) */
  noMatch: React.ReactNode;
}) {
  const t = useTranslations("Organiser");
  const tc = useTranslations("Common");
  const listId = useId();
  const [active, setActive] = useState(0);
  const [details, setDetails] = useState<Record<string, PlayerDetail>>({});

  const results = useMemo(() => {
    const words = queryWords(query);
    if (words.length === 0 || !candidates) return [];
    return candidates.filter((c) => matchesPrepared(words, c.key));
  }, [candidates, query]);
  const shown = results.slice(0, MAX_RESULTS);
  const idsKey = shown.map((c) => c.playerId).join(",");
  const stateOf = (c: PreparedCandidate) =>
    c.userId === ownerId
      ? t("ownerCanScore")
      : assigned.has(c.userId)
        ? `✓ ${t("assigned")}`
        : null;

  useEffect(() => {
    const missing = shown
      .filter((c) => !details[c.playerId])
      .map((c) => c.playerId);
    if (missing.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      playerDetails(missing).then((rows) => {
        if (cancelled) return;
        setDetails((d) => ({
          ...d,
          ...Object.fromEntries(rows.map((r) => [r.id, r])),
        }));
      });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (shown.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const c = shown[Math.min(active, shown.length - 1)];
      if (c && !stateOf(c)) onAdd(c);
    }
  }

  const searching = query.trim() !== "";

  return (
    <div className="flex flex-col gap-3">
      <SearchField
        role="combobox"
        aria-expanded={shown.length > 0}
        aria-controls={listId}
        aria-label={t("searchPeople")}
        placeholder={t("searchPeople")}
        autoComplete="off"
        autoFocus
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />

      {!searching && (
        <p className="text-body text-muted-foreground">
          {t("scorerSearchHint")}
        </p>
      )}
      {loadFailed && <Notice tone="error">{t("results.error")}</Notice>}
      {!candidates && !loadFailed && searching && (
        <p role="status" className="text-label text-muted-foreground">
          {tc("loading")}
        </p>
      )}
      {candidates && searching && (
        <p role="status" className="text-label text-muted-foreground">
          {results.length === 0
            ? t("noPeople")
            : t("matchesHint", { n: results.length })}
        </p>
      )}

      <ul id={listId} role="listbox" className="flex flex-col gap-3">
        {shown.map((c, i) => {
          const past = details[c.playerId]?.history ?? [];
          const state = stateOf(c);
          return (
            <PlayerResultRow
              key={c.userId}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              state={state ? "entered" : i === active ? "active" : "default"}
              name={c.name}
              country={countryName(c.country)}
              history={
                past.length > 0
                  ? `${t("pastTournaments")}: ${past.join(", ")}`
                  : undefined
              }
              action={
                state ? (
                  <span className="shrink-0 text-label font-semibold text-muted-foreground">
                    {state}
                  </span>
                ) : (
                  <Button size="touch" onClick={() => onAdd(c)}>
                    {t("addEntry")}
                  </Button>
                )
              }
            />
          );
        })}
      </ul>

      {candidates && searching && results.length > 0 && (
        <button
          type="button"
          onClick={() => onByEmail(results.length)}
          className="flex min-h-touch w-full items-center gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-left text-body text-muted-foreground hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand"
        >
          <PlusIcon className="size-5 text-brand" />
          <span>
            {t("createRowLead")}{" "}
            <span className="font-semibold text-brand">{t("addByEmail")}</span>
          </span>
        </button>
      )}
      {(candidates || loadFailed) &&
        searching &&
        results.length === 0 &&
        noMatch}
    </div>
  );
}
