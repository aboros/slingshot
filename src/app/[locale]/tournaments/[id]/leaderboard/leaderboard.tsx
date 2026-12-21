"use client";

import "flag-icons/css/flag-icons.min.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Badge,
  CheckRow,
  Chip,
  DisplayRow,
  ListRow,
  PageHeader,
} from "@/components/ds";
import { FilterIcon } from "@/components/ds/icons";
import { cn } from "@/lib/utils";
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
  const tStatus = useTranslations("Status");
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

  const flagNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "region" }),
    [locale],
  );
  const big = options.display;
  const scrollRef = useRef<HTMLDivElement>(null);
  useAutoScroll(big, scrollRef);
  const [sheetOpen, setSheetOpen] = useState(false);
  const allRows = rows.flatMap((g) => g.rows);
  const finished = tournament.status === "finished";
  // The chip reports the tournament status; only a live board reports the
  // connection ("Reconnecting").
  const live = finished
    ? tStatus("finished")
    : connected
      ? t("live")
      : t("reconnecting");
  const chipTone = finished ? "finished" : connected ? "live" : "warn";
  const subtitle = [
    t("title"),
    options.afterRound !== null
      ? t("afterRoundN", { n: options.afterRound })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const flag = (r: Row) =>
    r.country && (
      <span
        role="img"
        aria-label={flagNames.of(r.country) ?? r.country}
        title={flagNames.of(r.country) ?? r.country}
        className={`fi fi-${r.country.toLowerCase()} mr-2`}
      />
    );
  const nameOf = (r: Row) =>
    r.isChild ? r.name : <Link href={`/players/${r.playerId}`}>{r.name}</Link>;

  if (big) {
    return (
      <div
        ref={scrollRef}
        className="dark fixed inset-0 z-50 overflow-auto bg-background px-10 py-8 text-foreground"
      >
        <div className="mx-auto flex max-w-[1840px] flex-col gap-4">
          <div className="flex items-start justify-between gap-6">
            <div>
              <h1 className="text-[40px] leading-[48px] font-bold tracking-tight">
                {tournament.name}
              </h1>
              <p className="text-body text-muted-foreground">{subtitle}</p>
            </div>
            <div className="flex items-center gap-4">
              <Badge tone={chipTone} role="status">
                {live}
              </Badge>
              <span className="text-body text-muted-foreground">
                csuzli.com
              </span>
              <button
                type="button"
                className="min-h-touch rounded-xl border-[1.5px] border-border px-4 text-body font-semibold"
                onClick={() => setOptions({ display: false })}
              >
                {t("exitDisplay")}
              </button>
            </div>
          </div>
          {allRows.length === 0 ? (
            <p className="text-heading text-muted-foreground">{t("empty")}</p>
          ) : (
            rows.map((g) =>
              g.rows.length === 0 && g.category ? null : (
                <section
                  key={g.category?.id ?? "all"}
                  className="flex flex-col"
                >
                  {g.category && rows.length > 1 && (
                    <h2 className="py-3 text-heading font-bold">
                      {g.category.label}
                    </h2>
                  )}
                  {g.rows.map((r) => (
                    <DisplayRow
                      key={r.entryId}
                      data-entry={r.entryId}
                      className={
                        flash.has(r.entryId) ? "bg-warn-soft" : undefined
                      }
                      rank={r.rank ?? "–"}
                      rankTone={
                        r.rank === 1
                          ? "accent"
                          : (r.rank ?? 99) > 3
                            ? "muted"
                            : "default"
                      }
                      leader={r.rank === 1}
                      name={r.name}
                      country={r.country ?? ""}
                      round={`${r.roundsFinished}/${r.totalRounds}`}
                      points={r.points}
                    />
                  ))}
                </section>
              ),
            )
          )}
        </div>
      </div>
    );
  }

  const selectedCat = options.cats.length === 1 ? options.cats[0] : null;
  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        className="px-0"
        title={tournament.name}
        subtitle={subtitle}
        trailing={
          <Badge tone={chipTone} role="status">
            {live}
          </Badge>
        }
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {config.categories.length > 1 && (
          <Chip
            selected={options.cats.length === 0}
            onClick={() => setOptions({ cats: [] })}
          >
            {t("all")}
          </Chip>
        )}
        {config.categories.map((c) => (
          <Chip
            key={c.id}
            selected={
              config.categories.length === 1 ? true : selectedCat === c.id
            }
            onClick={() => setOptions({ cats: [c.id] })}
          >
            {c.label}
          </Chip>
        ))}
        <Chip onClick={() => setSheetOpen(true)}>
          <FilterIcon className="size-[18px]" />
          {t("filters")}
        </Chip>
      </div>
      <FilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)}>
        <Controls
          options={options}
          config={config}
          maxRounds={maxRounds}
          onChange={setOptions}
        />
      </FilterSheet>

      {allRows.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("empty")}</p>
      ) : (
        rows.map((g) =>
          g.rows.length === 0 && g.category ? null : (
            <section key={g.category?.id ?? "all"} className="flex flex-col">
              {g.category && rows.length > 1 && (
                <h2 className="pt-2 pb-1 text-body font-bold">
                  {g.category.label}
                </h2>
              )}
              <ol className="-mx-4 flex flex-col">
                {g.rows.map((r) => (
                  <li key={r.entryId}>
                    <details
                      data-entry={r.entryId}
                      className={cn(
                        "group border-b transition-colors duration-700",
                        flash.has(r.entryId) && "bg-warn-soft",
                      )}
                    >
                      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        <ListRow
                          className="border-b-0"
                          rank={r.rank ?? "–"}
                          rankTone={
                            r.rank === 1
                              ? "accent"
                              : (r.rank ?? 99) > 3
                                ? "muted"
                                : "default"
                          }
                          leader={r.rank === 1}
                          name={
                            <>
                              {flag(r)}
                              {nameOf(r)}
                            </>
                          }
                          meta={[
                            !g.category ? r.category : null,
                            t("roundsOf", {
                              n: r.roundsFinished,
                              total: r.totalRounds,
                            }),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          points={r.points}
                        />
                      </summary>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 px-4 pb-3 text-label text-muted-foreground">
                        <dt>{t("rounds")}</dt>
                        <dd className="text-right font-mono text-foreground">
                          {r.roundsFinished}/{r.totalRounds}
                        </dd>
                        <dt>{t("hitsShots")}</dt>
                        <dd className="text-right font-mono text-foreground">
                          {r.hits}/{r.shots}
                        </dd>
                        <dt>{t("hitRate")}</dt>
                        <dd className="text-right font-mono text-foreground">
                          {r.hitRate === null
                            ? "–"
                            : `${Math.round(r.hitRate * 100)}%`}
                        </dd>
                        {r.shootoffPoints > 0 && (
                          <>
                            <dt>{t("shootoffPoints")}</dt>
                            <dd className="text-right font-mono text-foreground">
                              +{r.shootoffPoints}
                            </dd>
                          </>
                        )}
                      </dl>
                    </details>
                  </li>
                ))}
              </ol>
            </section>
          ),
        )
      )}
    </div>
  );
}

/** Bottom sheet on a native <dialog>: focus trap and Escape come for free. */
function FilterSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("Leaderboard");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="lb-filters-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mt-auto max-h-[85vh] w-full max-w-none overflow-auto rounded-t-lg bg-background p-0 text-foreground backdrop:bg-foreground/40"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-8">
        <h2 id="lb-filters-title" className="text-lead font-bold">
          {t("filters")}
        </h2>
        {children}
        <Button size="primary" onClick={onClose}>
          {t("done")}
        </Button>
      </div>
    </dialog>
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
  const select =
    "h-touch rounded-xl border-[1.5px] border-border bg-background px-3 text-body";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip
          selected={options.afterRound === null}
          onClick={() => onChange({ afterRound: null })}
        >
          {t("modeLive")}
        </Chip>
        <Chip
          selected={options.afterRound !== null}
          onClick={() => onChange({ afterRound: options.afterRound ?? 1 })}
        >
          {t("modeAfter")}
        </Chip>
        {options.afterRound !== null && (
          <label className="flex items-center gap-2 text-body">
            {t("afterRound")}
            <select
              className={select}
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
      </div>
      <label className="flex items-center justify-between gap-3 text-body font-semibold">
        {t("minRounds")}
        <select
          className={select}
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
      <fieldset className="flex flex-col">
        <legend className="sr-only">{t("categories")}</legend>
        {config.categories.map((c) => (
          <CheckRow
            key={c.id}
            label={c.label}
            checked={options.cats.length === 0 || options.cats.includes(c.id)}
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
        ))}
      </fieldset>
      <CheckRow
        label={t("wsaOnly")}
        checked={options.wsa}
        onChange={(e) => onChange({ wsa: e.target.checked })}
      />
      <CheckRow
        label={t("combined")}
        checked={options.view === "combined"}
        onChange={() =>
          onChange({
            view: options.view === "combined" ? "tables" : "combined",
          })
        }
      />
      <Button
        size="touch"
        variant="outline"
        onClick={() => onChange({ display: true })}
      >
        {t("displayMode")}
      </Button>
    </div>
  );
}

/** Slowly scrolls long lists in display mode; pauses while someone interacts, loops at the end. */
function useAutoScroll(
  enabled: boolean,
  ref: React.RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pausedUntil = 0;
    let raf = 0;
    let last = performance.now();
    let endedAt = 0;
    const pause = () => (pausedUntil = performance.now() + 10_000);
    const events = ["touchstart", "wheel", "keydown", "mousedown"] as const;
    events.forEach((e) => el.addEventListener(e, pause, { passive: true }));
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const max = el.scrollHeight - el.clientHeight;
      if (max > 4 && now > pausedUntil) {
        if (el.scrollTop >= max - 1) {
          if (!endedAt) endedAt = now;
          if (now - endedAt > 4000) {
            el.scrollTo({ top: 0 });
            endedAt = 0;
            pausedUntil = now + 4000;
          }
        } else {
          endedAt = 0;
          el.scrollBy(0, (dt / 1000) * 30);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      events.forEach((e) => el.removeEventListener(e, pause));
    };
  }, [enabled, ref]);
}
