"use client";

import "flag-icons/css/flag-icons.min.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  entryInputs,
  loadLiveData,
  shootoffsOf,
  type LiveData,
} from "@/lib/leaderboard-data";
import {
  parseOptions,
  toQuery,
  type LbOptions,
} from "@/lib/leaderboard-options";
import type { BoardConfig } from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/client";
import { categoryLeaderboard, rankEntries, type RankedEntry } from "@/rules";

type Props = {
  tournament: { id: string; name: string; status: string };
  config: BoardConfig;
  initial: LiveData;
  locale: string;
};

type Row = RankedEntry & {
  name: string;
  country: string | null;
  playerId: string;
  isChild: boolean;
  categoryId: string;
  category: string;
  totalRounds: number;
};

const RESYNC_MS = 30_000;

export function Leaderboard({ tournament, config, initial, locale }: Props) {
  const t = useTranslations("Leaderboard");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const options = useMemo(() => parseOptions(sp), [sp]);
  const [data, setData] = useState<LiveData>(initial);
  const [connected, setConnected] = useState(true);

  // --- Realtime: subscribe first, then load, then apply what arrived meanwhile.
  useEffect(() => {
    const supabase = createClient();
    let loading = false;
    let buffer: (() => void)[] = [];
    let disposed = false;

    const apply = (fn: (d: LiveData) => LiveData) => {
      if (loading) buffer.push(() => setData(fn));
      else setData(fn);
    };
    const resync = async () => {
      if (loading) return;
      loading = true;
      buffer = [];
      try {
        const fresh = await loadLiveData(supabase, tournament.id);
        if (disposed) return;
        setData(fresh);
      } finally {
        loading = false;
        const pending = buffer;
        buffer = [];
        pending.forEach((f) => f());
      }
    };

    const filter = `tournament_id=eq.${tournament.id}`;
    // The same event may be applied after a reload that already contains it:
    // every change is idempotent by row id.
    const upsert = <T extends { id: string }>(list: T[], row: T) =>
      list.some((x) => x.id === row.id) ? list : [...list, row];
    const drop = <T extends { id: string }>(list: T[], id: string) =>
      list.filter((x) => x.id !== id);

    const channel = supabase
      .channel(`leaderboard-${tournament.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shots", filter },
        (p) => {
          const row = p.new as {
            id: string;
            entry_id: string;
            round_number: number;
            position: number;
            hit: boolean;
            voided_at: string | null;
          };
          if (p.eventType === "INSERT" && !row.voided_at)
            apply((d) => ({ ...d, shots: upsert(d.shots, row) }));
          else if (p.eventType === "UPDATE" && row.voided_at)
            apply((d) => ({ ...d, shots: drop(d.shots, row.id) }));
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "forfeits", filter },
        (p) => {
          const row = p.new as {
            id: string;
            entry_id: string;
            round_number: number;
            voided_at: string | null;
          };
          if (p.eventType === "INSERT" && !row.voided_at)
            apply((d) => ({ ...d, forfeits: upsert(d.forfeits, row) }));
          else if (p.eventType === "UPDATE" && row.voided_at)
            apply((d) => ({ ...d, forfeits: drop(d.forfeits, row.id) }));
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shootoff_shots", filter },
        (p) => {
          const row = p.new as {
            id: string;
            shootoff_id: string;
            entry_id: string;
            round_number: number;
            position: number;
            hit: boolean;
            voided_at: string | null;
          };
          if (p.eventType === "INSERT" && !row.voided_at) {
            // A new shoot-off is only announced by its first shot: reload the structure.
            apply((d) => ({
              ...d,
              shootoffShots: upsert(d.shootoffShots, row),
            }));
            void resync();
          } else if (p.eventType === "UPDATE" && row.voided_at)
            apply((d) => ({
              ...d,
              shootoffShots: drop(d.shootoffShots, row.id),
            }));
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true);
          void resync();
          // SUBSCRIBED can precede the server streaming changes (see
          // docs/schema.md): a second load shortly after closes that gap.
          setTimeout(() => void resync(), 2500);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnected(false);
        }
      });

    const onVisible = () => {
      if (document.visibilityState === "visible") void resync();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Safety net: setup changes (entries, rules) and missed events.
    const timer = setInterval(() => void resync(), RESYNC_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [tournament.id]);

  // --- Derived rows.
  const maxRounds = Math.max(
    1,
    ...config.categories.map((c) => c.rounds.length),
  );
  const rows = useMemo(() => {
    const cats = config.categories.filter(
      (c) =>
        c.rounds.length > 0 &&
        (options.cats.length === 0 || options.cats.includes(c.id)),
    );
    const perCategory = cats.map((c) => {
      const ids = config.entries
        .filter((e) => e.categoryId === c.id)
        .map((e) => e.id);
      const lb = categoryLeaderboard(
        entryInputs(ids, data),
        c.rounds,
        c.points,
        shootoffsOf(c.id, data),
        {
          afterRound: options.afterRound,
          wsaOnly: options.wsa,
          minRounds: options.minRounds,
        },
      );
      const decorate = (r: RankedEntry): Row => {
        const e = config.entries.find((x) => x.id === r.entryId)!;
        return {
          ...r,
          name: e.name,
          country: e.country,
          playerId: e.playerId,
          isChild: e.isChild,
          categoryId: c.id,
          category: c.label,
          totalRounds: lb.totalRounds,
        };
      };
      return { category: c, rows: lb.rows.map(decorate) };
    });
    if (options.view === "combined") {
      const all = perCategory.flatMap((p) => p.rows);
      const ranked = rankEntries(all);
      const byId = new Map(all.map((r) => [r.entryId, r]));
      return [
        {
          category: null,
          rows: ranked.map((r) => ({ ...byId.get(r.entryId)!, ...r })),
        },
      ];
    }
    return perCategory;
  }, [config, data, options]);

  // --- Highlight rows whose points just changed (state adjusted during render,
  // the documented alternative to an effect that sets state).
  const pointsKey = rows
    .flatMap((g) => g.rows.map((r) => `${r.entryId}:${r.points}`))
    .join(",");
  const [seen, setSeen] = useState<{
    key: string;
    points: Map<string, number>;
  }>({ key: pointsKey, points: new Map() });
  const [flash, setFlash] = useState<Set<string>>(new Set());
  if (seen.key !== pointsKey) {
    const next = new Map<string, number>();
    const changed = new Set<string>();
    for (const g of rows)
      for (const r of g.rows) {
        next.set(r.entryId, r.points);
        const prev = seen.points.get(r.entryId);
        if (prev !== undefined && prev !== r.points) changed.add(r.entryId);
      }
    setSeen({ key: pointsKey, points: next });
    if (changed.size > 0) setFlash(changed);
  }
  useEffect(() => {
    if (flash.size === 0) return;
    const timer = setTimeout(() => setFlash(new Set()), 3000);
    return () => clearTimeout(timer);
  }, [flash]);

  const setOptions = useCallback(
    (patch: Partial<LbOptions>) => {
      const q = toQuery({ ...options, ...patch });
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [options, pathname, router],
  );

  useAutoScroll(options.display);

  const flagNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "region" }),
    [locale],
  );
  const big = options.display;

  return (
    <div
      className={big ? "flex flex-col gap-6 text-xl" : "flex flex-col gap-5"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className={big ? "text-4xl font-bold" : "text-2xl font-semibold"}>
          {tournament.name}
        </h1>
        <span className="text-sm text-muted-foreground" role="status">
          {connected ? t("live") : t("reconnecting")}
        </span>
      </div>

      {!big && (
        <Controls
          options={options}
          config={config}
          maxRounds={maxRounds}
          onChange={setOptions}
        />
      )}
      {big && (
        <button
          type="button"
          className="self-start text-xs text-muted-foreground underline"
          onClick={() => setOptions({ display: false })}
        >
          {t("exitDisplay")}
        </button>
      )}

      {rows.every((g) => g.rows.length === 0) ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        rows.map((g) =>
          g.rows.length === 0 && g.category ? null : (
            <section
              key={g.category?.id ?? "all"}
              className="flex flex-col gap-2"
            >
              {g.category && (
                <h2
                  className={
                    big ? "text-3xl font-semibold" : "text-lg font-semibold"
                  }
                >
                  {g.category.label}
                </h2>
              )}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left">
                  <thead className="bg-muted/50 text-sm">
                    <tr>
                      <th className="p-2">{t("rank")}</th>
                      <th className="p-2">{t("name")}</th>
                      {!g.category && <th className="p-2">{t("category")}</th>}
                      <th className="p-2 text-right">{t("points")}</th>
                      <th className="p-2 text-right">{t("rounds")}</th>
                      <th className="hidden p-2 text-right sm:table-cell">
                        {t("hitsShots")}
                      </th>
                      <th className="hidden p-2 text-right sm:table-cell">
                        {t("hitRate")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((r) => (
                      <tr
                        key={r.entryId}
                        data-entry={r.entryId}
                        className={
                          "border-t transition-colors duration-700 " +
                          (flash.has(r.entryId)
                            ? "bg-yellow-100 dark:bg-yellow-900/40"
                            : "")
                        }
                      >
                        <td className="p-2 font-medium">{r.rank ?? "–"}</td>
                        <td className="p-2">
                          <span className="inline-flex items-center gap-2">
                            {r.country && (
                              <span
                                role="img"
                                aria-label={
                                  flagNames.of(r.country) ?? r.country
                                }
                                title={flagNames.of(r.country) ?? r.country}
                                className={`fi fi-${r.country.toLowerCase()}`}
                              />
                            )}
                            {r.isChild ? (
                              r.name
                            ) : (
                              <Link
                                href={`/players/${r.playerId}`}
                                className="underline-offset-2 hover:underline"
                              >
                                {r.name}
                              </Link>
                            )}
                          </span>
                        </td>
                        {!g.category && <td className="p-2">{r.category}</td>}
                        <td className="p-2 text-right font-semibold tabular-nums">
                          {r.points}
                          {r.shootoffPoints > 0 && (
                            <span
                              className="ml-1 text-xs font-normal text-muted-foreground"
                              title={t("shootoffPoints")}
                            >
                              (+{r.shootoffPoints})
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {r.roundsFinished}/{r.totalRounds}
                        </td>
                        <td className="hidden p-2 text-right tabular-nums sm:table-cell">
                          {r.hits}/{r.shots}
                        </td>
                        <td className="hidden p-2 text-right tabular-nums sm:table-cell">
                          {r.hitRate === null
                            ? "–"
                            : `${Math.round(r.hitRate * 100)}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ),
        )
      )}
    </div>
  );
}

function Controls({
  options,
  config,
  maxRounds,
  onChange,
}: {
  options: LbOptions;
  config: BoardConfig;
  maxRounds: number;
  onChange: (p: Partial<LbOptions>) => void;
}) {
  const t = useTranslations("Leaderboard");
  const toggleCat = (id: string) =>
    onChange({
      cats: options.cats.includes(id)
        ? options.cats.filter((c) => c !== id)
        : [...options.cats, id],
    });
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={options.afterRound === null ? "default" : "outline"}
          aria-pressed={options.afterRound === null}
          onClick={() => onChange({ afterRound: null })}
        >
          {t("modeLive")}
        </Button>
        <Button
          size="sm"
          variant={options.afterRound !== null ? "default" : "outline"}
          aria-pressed={options.afterRound !== null}
          onClick={() => onChange({ afterRound: options.afterRound ?? 1 })}
        >
          {t("modeAfter")}
        </Button>
        {options.afterRound !== null && (
          <label className="flex items-center gap-2">
            {t("afterRound")}
            <select
              className="rounded border bg-background p-1"
              value={options.afterRound}
              onChange={(e) => onChange({ afterRound: Number(e.target.value) })}
            >
              {Array.from({ length: maxRounds }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="mx-1 text-muted-foreground">|</span>
        <Button
          size="sm"
          variant={options.view === "combined" ? "default" : "outline"}
          aria-pressed={options.view === "combined"}
          onClick={() =>
            onChange({
              view: options.view === "combined" ? "tables" : "combined",
            })
          }
        >
          {t("combined")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onChange({ display: true })}
        >
          {t("displayMode")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <fieldset className="flex flex-wrap items-center gap-x-3">
          <legend className="sr-only">{t("categories")}</legend>
          {config.categories.map((c) => (
            <label key={c.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={
                  options.cats.length === 0 || options.cats.includes(c.id)
                }
                onChange={() => {
                  if (options.cats.length === 0)
                    onChange({
                      cats: config.categories
                        .map((x) => x.id)
                        .filter((x) => x !== c.id),
                    });
                  else toggleCat(c.id);
                }}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          {t("minRounds")}
          <select
            className="rounded border bg-background p-1"
            value={options.minRounds}
            onChange={(e) => onChange({ minRounds: Number(e.target.value) })}
          >
            {Array.from({ length: maxRounds + 1 }, (_, i) => i).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={options.wsa}
            onChange={(e) => onChange({ wsa: e.target.checked })}
          />
          {t("wsaOnly")}
        </label>
      </div>
    </div>
  );
}

/** Slowly scrolls long lists in display mode; pauses while someone interacts, loops at the end. */
function useAutoScroll(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pausedUntil = 0;
    let raf = 0;
    let last = performance.now();
    let endedAt = 0;
    const pause = () => (pausedUntil = performance.now() + 10_000);
    const events = ["touchstart", "wheel", "keydown", "mousedown"] as const;
    events.forEach((e) => window.addEventListener(e, pause, { passive: true }));
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 4 && now > pausedUntil) {
        if (window.scrollY >= max - 1) {
          if (!endedAt) endedAt = now;
          if (now - endedAt > 4000) {
            window.scrollTo({ top: 0 });
            endedAt = 0;
            pausedUntil = now + 4000;
          }
        } else {
          endedAt = 0;
          window.scrollBy(0, (dt / 1000) * 30);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      events.forEach((e) => window.removeEventListener(e, pause));
    };
  }, [enabled]);
}
