"use client";

import "flag-icons/css/flag-icons.min.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Badge,
  CheckRow,
  Chip,
  DisplayRow,
  ListRow,
  BottomSheet,
} from "@/components/ds";
import { ChartIcon, FilterIcon } from "@/components/ds/icons";
import {
  TournamentBar,
  useStatusBadge,
  ViewChips,
  WideView,
} from "@/components/tournament-view";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import {
  entryInputs,
  shootoffsOf,
  type LiveData,
} from "@/lib/leaderboard-data";
import {
  BY_CATEGORY,
  COMBINED,
  parseOptions,
  toQuery,
  type LbOptions,
} from "@/lib/leaderboard-options";
import type { BoardConfig } from "@/lib/scoring-data";
import { useTournamentData } from "@/lib/use-tournament-data";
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

export function Leaderboard({ tournament, config, initial, locale }: Props) {
  const t = useTranslations("Leaderboard");
  const ts = useTranslations("Statistics");
  const pathname = usePathname();
  const sp = useSearchParams();
  const options = useMemo(() => parseOptions(sp), [sp]);
  const { data, connected } = useTournamentData({
    tournament,
    channel: "leaderboard",
    initial,
  });

  // --- Derived rows.
  const maxRounds = Math.max(
    1,
    ...config.categories.map((c) => c.rounds.length),
  );
  // With one category there are no tabs; an unknown one falls back to Combined.
  const tabbed = config.categories.length > 1;
  const tab = !tabbed
    ? COMBINED
    : options.tab === BY_CATEGORY ||
        config.categories.some((c) => c.id === options.tab)
      ? options.tab
      : COMBINED;
  const oneCategory = tab !== COMBINED && tab !== BY_CATEGORY;
  const rows = useMemo(() => {
    const cats = config.categories.filter(
      (c) =>
        c.rounds.length > 0 &&
        (oneCategory
          ? c.id === tab
          : options.cats.length === 0 || options.cats.includes(c.id)),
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
    if (tab === COMBINED) {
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
  }, [config, data, options, tab, oneCategory]);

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
      // From the URL, not from `options`: a second change can come before the
      // first one has rendered.
      const current = parseOptions(new URLSearchParams(window.location.search));
      const q = toQuery({ ...current, ...patch });
      // The History API keeps the URL in step without asking the server again.
      window.history.replaceState(null, "", q ? `${pathname}?${q}` : pathname);
    },
    [pathname],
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
  const badge = useStatusBadge(tournament.status, connected);
  const subtitle = [
    t("title"),
    // On a projector nothing else says which category is shown.
    options.display && oneCategory
      ? config.categories.find((c) => c.id === tab)?.label
      : null,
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
  // No prefetch: switching views must not ask the server for anything.
  const nameOf = (r: Row) =>
    r.isChild ? (
      r.name
    ) : (
      <Link href={`/players/${r.playerId}`} prefetch={false}>
        {r.name}
      </Link>
    );
  // Which sections get a category heading.
  const heading = (label: string) => (tab === BY_CATEGORY ? label : undefined);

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
              <Badge tone={badge.tone} role="status">
                {badge.label}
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
                  {g.category && heading(g.category.label) && (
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
                      category={tabbed && !g.category ? r.category : undefined}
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

  const chip = (key: string, label: string) => (
    <Chip
      key={key}
      selected={tab === key}
      onClick={() => setOptions({ tab: key })}
    >
      {label}
    </Chip>
  );
  const filters = (
    <Chip
      className={tabbed ? "lg:ml-auto" : undefined}
      onClick={() => setSheetOpen(true)}
    >
      <FilterIcon className="size-[18px]" />
      {t("filters")}
    </Chip>
  );
  return (
    <WideView>
      <TournamentBar
        title={tournament.name}
        subtitle={subtitle}
        backHref={`/tournaments/${tournament.id}`}
        backLabel={t("back")}
        badge={badge}
      />
      {tabbed ? (
        <div className="flex flex-col lg:flex-row lg:items-center lg:gap-4 lg:py-4">
          <ViewChips label={t("tabsLabel")} className="lg:min-w-0">
            {chip(COMBINED, t("tabCombined"))}
            {chip(BY_CATEGORY, t("tabByCategory"))}
            {config.categories.map((c) => chip(c.id, c.label))}
          </ViewChips>
          <div className="flex px-4 py-2 lg:ml-auto lg:p-0">{filters}</div>
        </div>
      ) : (
        <div className="flex px-4 py-3 lg:px-0">{filters}</div>
      )}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t("filters")}
      >
        <Controls
          options={options}
          config={config}
          maxRounds={maxRounds}
          categoryFilter={tabbed && !oneCategory}
          onChange={setOptions}
        />
        <Button size="primary" onClick={() => setSheetOpen(false)}>
          {t("done")}
        </Button>
      </BottomSheet>

      {allRows.length === 0 ? (
        <p className="px-4 py-4 text-body text-muted-foreground lg:px-0">
          {t("empty")}
        </p>
      ) : (
        rows.map((g) =>
          g.rows.length === 0 && g.category ? null : (
            <section key={g.category?.id ?? "all"} className="flex flex-col">
              {g.category && heading(g.category.label) && (
                <h2 className="px-4 pt-3 pb-1 text-body font-bold lg:px-0">
                  {g.category.label}
                </h2>
              )}
              <ol className="flex flex-col">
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
                            tabbed && !g.category ? r.category : null,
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
      <div className="px-4 pt-3 lg:px-0">
        <Link
          href={`/tournaments/${tournament.id}/statistics`}
          className={buttonVariants({
            variant: "outline",
            size: "primary",
            className: "w-full",
          })}
        >
          <ChartIcon className="size-5" />
          {ts("title")}
        </Link>
      </div>
    </WideView>
  );
}

function Controls({
  options,
  config,
  maxRounds,
  categoryFilter,
  onChange,
}: {
  options: LbOptions;
  config: BoardConfig;
  maxRounds: number;
  /** A single-category tab has nothing to filter. */
  categoryFilter: boolean;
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
      {categoryFilter && (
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
      )}
      <CheckRow
        label={t("wsaOnly")}
        checked={options.wsa}
        onChange={(e) => onChange({ wsa: e.target.checked })}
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
