"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Accordion,
  Badge,
  EntryRow,
  ChevronLeftIcon,
  FullScreenSheet,
  Notice,
  useStatusMessage,
} from "@/components/ds";
import { Button, buttonVariants } from "@/components/ui/button";
import { countryOptions } from "@/lib/countries";
import { normalizeName } from "@/lib/name-search";
import { Link, usePathname } from "@/i18n/navigation";
import {
  addEntryAction,
  loadPlayerNames,
  removeEntryAction,
  type EntryResult,
  type EntryRow as Entry,
  type PlayerNames,
  type PlayerName,
} from "../../actions";
import { isAddParam } from "./add-param";
import { AddGuestForm } from "./add-guest-form";
import { PlayerPicker, type PreparedPlayer } from "./player-picker";

type Sheet = { categoryId: string };
type Category = { id: string; label: string; isKids: boolean };
type Message = { tone: "ok" | "error"; text: string };

const SUCCESS = new Set(["entryAdded", "guestAdded", "entryRemoved"]);

const listUrl = (categoryId?: string) =>
  `${window.location.pathname}${categoryId ? `?cat=${categoryId}` : ""}`;
const sheetUrl = (s: Sheet) =>
  `${window.location.pathname}?add=player&cat=${s.categoryId}`;

/**
 * The entries screen: categories with their entries, and the Add player
 * sheet. Everything here runs in the browser (issue #42): opening and
 * closing a sheet is a state change (the URL follows through the History API,
 * so Back, reload and links keep working), and adding or removing an entry
 * updates the list at once and writes through a server action in the
 * background. The player names for the search are loaded once, when the screen
 * is idle, and kept.
 */
export function EntriesView({
  tournamentId,
  tournamentName,
  open,
  categories,
  entries: initialEntries,
  initialSheet,
  initialCategoryId,
}: {
  tournamentId: string;
  tournamentName: string;
  open: boolean;
  categories: Category[];
  entries: Entry[];
  initialSheet: Sheet | null;
  initialCategoryId: string | null;
}) {
  const t = useTranslations("Organiser");
  const locale = useLocale();
  const pathname = usePathname();
  const { show } = useStatusMessage();

  const [sheet, setSheet] = useState<Sheet | null>(initialSheet);
  // The search text, and whether the "create new player" view is shown
  // (with the number of matches it was reached from, for the back link).
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<{ matches: number } | null>(null);
  const [entries, setEntries] = useState(initialEntries);
  const [message, setMessage] = useState<Message | null>(null);
  const [names, setNames] = useState<PlayerNames | null>(null);
  const [namesFailed, setNamesFailed] = useState(false);
  // True once this screen pushed a history entry for the sheet.
  const pushed = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const namesRequest = useRef<Promise<void> | null>(null);

  const regionNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "region" }),
    [locale],
  );
  const countryName = useCallback(
    (code: string | null) => (code ? (regionNames.of(code) ?? code) : null),
    [regionNames],
  );
  const countries = useMemo(() => countryOptions(locale), [locale]);

  const resultText = (code: string) =>
    t.has(`results.${code}`) ? t(`results.${code}`) : t("results.error");

  // --- Player names: loaded once, prepared once, kept across sheet opens.
  const ensureNames = useCallback(() => {
    if (namesRequest.current) return;
    namesRequest.current = loadPlayerNames()
      .then((n) => {
        setNames(n);
        setNamesFailed(false);
      })
      .catch(() => {
        namesRequest.current = null;
        setNamesFailed(true);
      });
  }, []);
  useEffect(() => {
    if (!open) return;
    // A moment after first paint, so the screen is not delayed by it.
    const id = window.setTimeout(ensureNames, 150);
    return () => window.clearTimeout(id);
  }, [open, ensureNames]);
  const players = useMemo<PreparedPlayer[] | null>(
    () =>
      names &&
      names.names.map(([id, name, country, child, owner, account]) => ({
        id,
        name,
        country: country || null,
        isChild: child === 1,
        ownerId: owner || null,
        isAccount: account === 1,
        key: normalizeName(name),
      })),
    [names],
  );

  // --- Sheet state follows the History API (Back, Forward, links).
  useEffect(() => {
    function onPop() {
      const sp = new URLSearchParams(window.location.search);
      const cat = categories.find((c) => c.id === sp.get("cat"));
      if (open && isAddParam(sp.get("add")) && cat) {
        pushed.current = true;
        setMessage(null);
        setQuery("");
        setCreating(null);
        setSheet({ categoryId: cat.id });
        ensureNames();
      } else {
        setSheet(null);
      }
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [categories, open, ensureNames]);

  useEffect(() => {
    if (initialSheet) ensureNames();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Focus goes back to the button that opened the sheet.
  useEffect(() => {
    if (!sheet) opener.current?.focus();
  }, [sheet]);

  function openSheet(next: Sheet, trigger: HTMLElement) {
    opener.current = trigger;
    setMessage(null);
    setQuery("");
    setCreating(null);
    setSheet(next);
    window.history.pushState(null, "", sheetUrl(next));
    pushed.current = true;
    ensureNames();
  }

  function closeSheet() {
    const cat = sheet?.categoryId;
    setSheet(null);
    setMessage(null);
    setCreating(null);
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", listUrl(cat));
    }
  }

  // --- Writes: the list changes first, the server confirms (or undoes) it.
  function finish(result: EntryResult, inSheet: boolean) {
    const ok = SUCCESS.has(result.code);
    if (inSheet)
      setMessage({ tone: ok ? "ok" : "error", text: resultText(result.code) });
    else
      show({
        tone: ok ? "success" : "error",
        message: resultText(result.code),
      });
  }

  async function addExisting(player: PreparedPlayer) {
    if (!sheet) return;
    const categoryId = sheet.categoryId;
    const temp: Entry = {
      id: `pending-${categoryId}-${player.id}`,
      categoryId,
      playerId: player.id,
      name: player.name,
      country: player.country,
      isChild: player.isChild,
    };
    setEntries((list) => [...list, temp]);
    const result = await addEntryAction({
      tournamentId,
      categoryId,
      playerId: player.id,
    });
    setEntries((list) =>
      result.entry
        ? list.map((e) => (e.id === temp.id ? result.entry! : e))
        : list.filter((e) => e.id !== temp.id),
    );
    finish(result, true);
  }

  function guestResult(result: EntryResult) {
    if (result.entry) {
      const e = result.entry;
      setEntries((list) => [...list, e]);
      // The new guest is searchable at once, without reloading the names.
      setNames(
        (n) =>
          n && {
            ...n,
            names: [
              ...n.names,
              [
                e.playerId,
                e.name,
                e.country ?? "",
                0,
                n.viewerId,
                0,
              ] as PlayerName,
            ],
          },
      );
      // Back to an empty search, ready for the next player.
      setQuery("");
      setCreating(null);
    }
    finish(result, true);
  }

  async function remove(entry: Entry) {
    const before = entries;
    setEntries((list) => list.filter((e) => e.id !== entry.id));
    const result = await removeEntryAction({ entryId: entry.id });
    if (result.code !== "entryRemoved") setEntries(before);
    finish(result, false);
  }

  const sheetCategory = sheet
    ? categories.find((c) => c.id === sheet.categoryId)
    : undefined;
  const enteredIds = useMemo(
    () =>
      new Set(
        entries
          .filter((e) => e.categoryId === sheet?.categoryId)
          .map((e) => e.playerId),
      ),
    [entries, sheet?.categoryId],
  );

  function addLink(categoryId: string) {
    return {
      href: { pathname, query: { add: "player", cat: categoryId } },
      prefetch: false as const,
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        openSheet({ categoryId }, e.currentTarget);
      },
    };
  }

  function guestForm(focus: boolean) {
    if (!sheetCategory) return null;
    return (
      <AddGuestForm
        tournamentId={tournamentId}
        categoryId={sheetCategory.id}
        categoryLabel={sheetCategory.label}
        isKids={sheetCategory.isKids}
        countries={countries}
        initialName={query.trim()}
        autoFocus={focus}
        onResult={guestResult}
      />
    );
  }

  return (
    <>
      <div inert={sheet !== null} className="flex flex-col gap-5">
        {!open && <Notice tone="warn">{t("entriesLocked")}</Notice>}

        <section className="flex flex-col gap-3">
          {categories.map((c) => {
            const list = entries.filter((e) => e.categoryId === c.id);
            return (
              <Accordion
                key={c.id}
                defaultOpen={c.id === initialCategoryId}
                title={t("enteredIn", { category: c.label, n: list.length })}
                subtitle={list
                  .slice(0, 3)
                  .map((e) => e.name)
                  .join(", ")}
              >
                {list.length === 0 ? (
                  <p className="text-body text-muted-foreground">
                    {t("noEntries")}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {list.map((e) => (
                      <EntryRow
                        key={e.id}
                        name={e.name}
                        country={countryName(e.country)}
                        badge={
                          e.isChild && <Badge tone="warn">{t("child")}</Badge>
                        }
                        action={
                          open && (
                            <Button
                              variant="danger-outline"
                              size="touch"
                              disabled={e.id.startsWith("pending-")}
                              onClick={() => remove(e)}
                            >
                              {t("removeEntry")}
                            </Button>
                          )
                        }
                      />
                    ))}
                  </ul>
                )}
                {open && (
                  <div className="pt-2">
                    <Link
                      {...addLink(c.id)}
                      className={buttonVariants({
                        size: "touch",
                        className: "w-full",
                      })}
                    >
                      {t("addPlayer")}
                    </Link>
                  </div>
                )}
              </Accordion>
            );
          })}
        </section>
      </div>

      {open && sheet && sheetCategory && (
        <FullScreenSheet
          title={creating ? t("createPlayerTitle") : t("addPlayer")}
          subtitle={`${sheetCategory.label} · ${tournamentName}`}
          closeHref={{
            pathname,
            query: { cat: sheetCategory.id },
          }}
          onClose={closeSheet}
          closeLabel={t("sheetClose")}
          backLabel={t("sheetBack")}
        >
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          {creating ? (
            <>
              <button
                type="button"
                onClick={() => setCreating(null)}
                className="flex min-h-touch items-center gap-2 self-start text-body font-semibold text-brand"
              >
                <ChevronLeftIcon className="size-5" />
                {t("backToMatches", {
                  n: creating.matches,
                  query: query.trim(),
                })}
              </button>
              {guestForm(true)}
            </>
          ) : (
            <PlayerPicker
              players={players}
              loadFailed={namesFailed}
              entered={enteredIds}
              countryName={countryName}
              viewerId={names?.viewerId ?? ""}
              isAdmin={names?.isAdmin ?? false}
              ownerNames={names?.owners ?? {}}
              query={query}
              onQueryChange={setQuery}
              onAdd={addExisting}
              onCreate={(matches) => setCreating({ matches })}
              noMatch={guestForm(false)}
            />
          )}
        </FullScreenSheet>
      )}
    </>
  );
}
