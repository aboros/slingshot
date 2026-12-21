"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Notice, PlayerResultRow, SearchField } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { matchesPrepared, queryWords } from "@/lib/name-search";
import { playerDetails, type PlayerDetail } from "../../actions";

/** A player with the normalised name the search runs on (see `normalizeName`). */
export type PreparedPlayer = {
  id: string;
  name: string;
  country: string | null;
  isChild: boolean;
  key: string;
};

const MAX_RESULTS = 8;

/**
 * Body of the "Add user" sheet: filters while typing (no request), arrow keys
 * move through the results and Enter adds the highlighted player to the
 * sheet's category. Players already entered in that category are shown as
 * entered. The names come from the entries screen, which loads and prepares
 * them once (`players` is null until then); notes and past tournaments are
 * fetched only for the few results on screen.
 */
export function PlayerPicker({
  players,
  loadFailed,
  entered,
  countryName,
  onAdd,
}: {
  players: PreparedPlayer[] | null;
  loadFailed: boolean;
  /** Ids of the players already entered in this category */
  entered: Set<string>;
  countryName: (code: string | null) => string | null;
  onAdd: (player: PreparedPlayer) => void;
}) {
  const t = useTranslations("Organiser");
  const tc = useTranslations("Common");
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [details, setDetails] = useState<Record<string, PlayerDetail>>({});

  const results = useMemo(() => {
    const words = queryWords(query);
    if (words.length === 0 || !players) return [];
    const found: PreparedPlayer[] = [];
    for (const p of players) {
      if (matchesPrepared(words, p.key)) found.push(p);
    }
    return found;
  }, [players, query]);
  const shown = results.slice(0, MAX_RESULTS);
  const idsKey = shown.map((p) => p.id).join(",");

  useEffect(() => {
    const missing = shown.filter((p) => !details[p.id]).map((p) => p.id);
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
      const p = shown[Math.min(active, shown.length - 1)];
      if (p && !entered.has(p.id)) onAdd(p);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <SearchField
        role="combobox"
        aria-expanded={shown.length > 0}
        aria-controls={listId}
        aria-label={t("searchPlayers")}
        placeholder={t("searchPlayers")}
        autoComplete="off"
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />

      {loadFailed && <Notice tone="error">{t("results.error")}</Notice>}
      {!players && !loadFailed && query.trim() !== "" && (
        <p role="status" className="text-label text-muted-foreground">
          {tc("loading")}
        </p>
      )}
      {players && query.trim() !== "" && (
        <p role="status" className="text-label text-muted-foreground">
          {results.length === 0
            ? t("noPlayers")
            : t("matchesHint", { n: results.length })}
        </p>
      )}

      <ul id={listId} role="listbox" className="flex flex-col gap-3">
        {shown.map((p, i) => {
          const d = details[p.id];
          const done = entered.has(p.id);
          return (
            <PlayerResultRow
              key={p.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              state={done ? "entered" : i === active ? "active" : "default"}
              name={p.name}
              country={countryName(p.country)}
              badge={p.isChild && <Badge tone="warn">{t("child")}</Badge>}
              history={
                d && d.history.length > 0
                  ? `${t("pastTournaments")}: ${d.history.join(", ")}`
                  : undefined
              }
              note={d?.note ? `${t("privateNote")}: ${d.note}` : undefined}
              action={
                done ? (
                  <span className="shrink-0 text-label font-semibold text-muted-foreground">
                    ✓ {t("alreadyEntered")}
                  </span>
                ) : (
                  <Button size="touch" onClick={() => onAdd(p)}>
                    {t("addEntry")}
                  </Button>
                )
              }
            />
          );
        })}
      </ul>
    </div>
  );
}
