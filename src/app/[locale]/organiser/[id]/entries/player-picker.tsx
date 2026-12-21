"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, PlayerResultRow, SearchField } from "@/components/ds";
import { SubmitButton } from "@/components/ds/submit-button";
import { matchesPrepared, normalizeName, queryWords } from "@/lib/name-search";
import { addEntry, playerDetails, type PlayerDetail } from "../../actions";

export type PickerPlayer = {
  id: string;
  name: string;
  country: string | null;
  isChild: boolean;
};

const MAX_RESULTS = 8;

/**
 * Body of the "Add user" sheet: filters while typing (no reload), arrow keys
 * move through the results and Enter adds the highlighted player to the
 * sheet's category. Players already entered in that category are shown as
 * entered. The list of players is filtered here; notes and past tournaments
 * are fetched only for the few results on screen.
 */
export function PlayerPicker({
  tournamentId,
  categoryId,
  players,
  entered,
}: {
  tournamentId: string;
  categoryId: string;
  players: PickerPlayer[];
  /** Ids of the players already entered in this category */
  entered: string[];
}) {
  const t = useTranslations("Organiser");
  const locale = useLocale();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [details, setDetails] = useState<Record<string, PlayerDetail>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const enteredIds = useMemo(() => new Set(entered), [entered]);

  // Names are normalised once, when the list arrives; a keystroke then only
  // runs cheap substring checks on the prepared strings.
  const prepared = useMemo(
    () => players.map((p) => ({ player: p, key: normalizeName(p.name) })),
    [players],
  );
  const results = useMemo(() => {
    const words = queryWords(query);
    if (words.length === 0) return [];
    const found: PickerPlayer[] = [];
    for (const { player, key } of prepared) {
      if (matchesPrepared(words, key)) found.push(player);
    }
    return found;
  }, [prepared, query]);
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

  const isEntered = (p: PickerPlayer) => enteredIds.has(p.id);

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
      if (p && !isEntered(p)) {
        formRef.current
          ?.querySelector<HTMLButtonElement>(`[data-add="${p.id}"]`)
          ?.click();
      }
    }
  }

  return (
    <form ref={formRef} action={addEntry} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={tournamentId} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="cat" value={categoryId} />
      <input type="hidden" name="add" value="user" />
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

      {query.trim() !== "" && (
        <p role="status" className="text-label text-muted-foreground">
          {results.length === 0
            ? t("noPlayers")
            : t("matchesHint", { n: results.length })}
        </p>
      )}

      <ul id={listId} role="listbox" className="flex flex-col gap-3">
        {shown.map((p, i) => {
          const d = details[p.id];
          const done = isEntered(p);
          return (
            <PlayerResultRow
              key={p.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              state={done ? "entered" : i === active ? "active" : "default"}
              name={p.name}
              country={p.country}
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
                  <SubmitButton
                    size="touch"
                    name="playerId"
                    value={p.id}
                    data-add={p.id}
                  >
                    {t("addEntry")}
                  </SubmitButton>
                )
              }
            />
          );
        })}
      </ul>
    </form>
  );
}
