"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, SearchField } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { matchesName } from "@/lib/name-search";
import { addEntry, playerDetails, type PlayerDetail } from "../../actions";

export type PickerPlayer = {
  id: string;
  name: string;
  country: string | null;
  isChild: boolean;
};

const MAX_RESULTS = 8;

/**
 * "Add an existing player": filters while typing (no reload), arrow keys move
 * through the results and Enter adds the highlighted player to the chosen
 * category. Players already entered in that category are disabled. The list
 * of players is filtered here; notes and past tournaments are fetched only
 * for the few results on screen.
 */
export function PlayerPicker({
  tournamentId,
  categories,
  players,
  entered,
}: {
  tournamentId: string;
  categories: { id: string; label: string }[];
  players: PickerPlayer[];
  /** Category ids each player is already entered in */
  entered: Record<string, string[]>;
}) {
  const t = useTranslations("Organiser");
  const locale = useLocale();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [active, setActive] = useState(0);
  const [details, setDetails] = useState<Record<string, PlayerDetail>>({});
  const formRef = useRef<HTMLFormElement>(null);

  const results = useMemo(
    () =>
      query.trim() === ""
        ? []
        : players.filter((p) => matchesName(query, p.name)),
    [players, query],
  );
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

  const isEntered = (p: PickerPlayer) =>
    (entered[p.id] ?? []).includes(categoryId);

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
      <div className="flex gap-3">
        <SearchField
          className="min-w-0 flex-1"
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-label={t("searchPlayers")}
          placeholder={t("searchPlayers")}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <select
          name="categoryId"
          aria-label={t("category")}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="h-[52px] w-28 shrink-0 rounded-xl border-[1.5px] border-border bg-transparent px-3 text-body font-semibold"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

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
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              className={
                done
                  ? "flex items-center gap-3 rounded-2xl bg-surface p-3.5"
                  : i === active
                    ? "flex items-center gap-3 rounded-2xl border-2 border-hit p-3.5"
                    : "flex items-center gap-3 rounded-2xl border-[1.5px] p-3.5"
              }
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[18px] leading-[22px] font-semibold">
                  {p.name}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-label text-muted-foreground">
                  {p.country && <span>{p.country}</span>}
                  {p.isChild && <Badge tone="warn">{t("child")}</Badge>}
                  {d && d.history.length > 0 && (
                    <span>
                      {t("pastTournaments")}: {d.history.join(", ")}
                    </span>
                  )}
                </span>
                {d?.note && (
                  <span className="text-label">
                    {t("privateNote")}: {d.note}
                  </span>
                )}
              </div>
              {done ? (
                <span className="shrink-0 text-label font-semibold text-muted-foreground">
                  ✓ {t("alreadyEntered")}
                </span>
              ) : (
                <Button
                  type="submit"
                  size="touch"
                  name="playerId"
                  value={p.id}
                  data-add={p.id}
                >
                  {t("addEntry")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </form>
  );
}
