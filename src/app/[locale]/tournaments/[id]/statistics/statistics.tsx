"use client";

import { useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppBar, Badge, Chip } from "@/components/ds";
import { ChevronLeftIcon } from "@/components/ds/icons";
import { Link } from "@/i18n/navigation";
import {
  entryInputs,
  loadLiveData,
  shootoffsOf,
  type LiveData,
} from "@/lib/leaderboard-data";
import type { BoardConfig } from "@/lib/scoring-data";
import {
  parseStatOptions,
  toStatQuery,
  type StatOptions,
} from "@/lib/statistics-options";
import { useLiveData } from "@/lib/use-live-data";
import { cn } from "@/lib/utils";
import {
  progression,
  roundTable,
  type RoundTableRow,
  type StatisticsCategory,
} from "@/rules";
import { ProgressionChart, type Slots } from "./progression";
import { RoundTableView } from "./round-table";

type Props = {
  tournament: { id: string; name: string; status: string };
  config: BoardConfig;
  initial: LiveData;
};

/** What both tabs need to know about an entry besides its numbers. */
export type EntryInfo = {
  name: string;
  playerId: string;
  isChild: boolean;
  category: string;
  totalRounds: number;
};

export function Statistics({ tournament, config, initial }: Props) {
  const t = useTranslations("Statistics");
  const tl = useTranslations("Leaderboard");
  const tStatus = useTranslations("Status");
  const pathname = usePathname();
  const sp = useSearchParams();
  const options = useMemo(() => parseStatOptions(sp), [sp]);
  const { data, connected } = useLiveData<LiveData>({
    tournamentId: tournament.id,
    channel: "statistics",
    initial,
    load: loadLiveData,
    keys: ["shots", "forfeits", "shootoffShots"],
  });

  const categories = useMemo(
    () => config.categories.filter((c) => c.rounds.length > 0),
    [config],
  );
  const combined = options.view === "combined" && categories.length > 1;
  const selected =
    categories.find((c) => c.id === options.view) ?? categories[0];
  const view = combined ? "combined" : (selected?.id ?? "");

  const shown = useMemo(
    (): StatisticsCategory[] =>
      categories
        .filter((c) => view === "combined" || c.id === view)
        .map((c) => {
          const entries = config.entries.filter((e) => e.categoryId === c.id);
          const inputs = entryInputs(
            entries.map((e) => e.id),
            data,
          );
          return {
            categoryId: c.id,
            rounds: c.rounds,
            points: c.points,
            shootoffs: shootoffsOf(c.id, data),
            entries: inputs.map((input, i) => ({
              ...input,
              name: entries[i]!.name,
            })),
          };
        }),
    [categories, config, data, view],
  );
  const info = useMemo(
    () =>
      new Map<string, EntryInfo>(
        config.entries.map((e) => {
          const c = config.categories.find((x) => x.id === e.categoryId)!;
          return [
            e.id,
            {
              name: e.name,
              playerId: e.playerId,
              isChild: e.isChild,
              category: c.label,
              totalRounds: c.rounds.length,
            },
          ];
        }),
      ),
    [config],
  );
  const table = useMemo(() => roundTable(shown), [shown]);
  const placings = useMemo(
    () => (options.tab === "progression" ? progression(shown) : null),
    [shown, options.tab],
  );

  // Highlighted lines per view; not in the URL, and kept across tab switches.
  const [picked, setPicked] = useState<Record<string, Slots>>({});

  // The History API keeps the URL in step without asking the server again.
  const set = (patch: Partial<StatOptions>) => {
    const q = toStatQuery({ tab: options.tab, view, ...patch });
    window.history.replaceState(null, "", q ? `${pathname}?${q}` : pathname);
  };

  const finished = tournament.status === "finished";
  const badge =
    tournament.status === "live"
      ? {
          tone: connected ? ("live" as const) : ("warn" as const),
          label: connected ? tl("live") : tl("reconnecting"),
        }
      : {
          tone: finished ? ("finished" as const) : ("open" as const),
          label: tStatus(finished ? "finished" : "open"),
        };
  const empty = data.shots.length === 0 && data.forfeits.length === 0;
  const hasEntries = table.rows.length > 0;

  const tab = (key: StatOptions["tab"], label: string) => (
    <button
      type="button"
      aria-pressed={options.tab === key}
      onClick={() => set({ tab: key })}
      className={cn(
        "min-h-touch flex-1 rounded-xl border-[1.5px] px-2 text-[15px] leading-5 lg:flex-none lg:px-10",
        options.tab === key
          ? "border-border bg-background font-bold"
          : "border-transparent font-medium text-muted-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    // Wider than the page column on large screens: the table and chart use it.
    <div className="-mx-4 -mt-4 flex flex-col lg:relative lg:left-1/2 lg:mx-0 lg:w-[min(100vw-4rem,1280px)] lg:-translate-x-1/2">
      <AppBar
        className="pt-2"
        back={
          <Link
            href={`/tournaments/${tournament.id}/leaderboard`}
            aria-label={t("back")}
            className="flex size-touch shrink-0 items-center justify-center rounded-xl"
          >
            <ChevronLeftIcon strokeWidth={2.2} />
          </Link>
        }
        title={<h1>{tournament.name}</h1>}
        subtitle={t("title")}
        trailing={
          <Badge tone={badge.tone} role="status">
            {badge.label}
          </Badge>
        }
      />
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:py-4">
        <div
          role="group"
          aria-label={t("tabsLabel")}
          className="flex gap-1 bg-surface px-4 py-2 lg:rounded-2xl lg:p-1"
        >
          {tab("rounds", t("tabRounds"))}
          {tab("progression", t("tabProgression"))}
        </div>
        {!empty && categories.length > 1 && (
          <div
            role="group"
            aria-label={t("viewsLabel")}
            className="flex gap-2 overflow-x-auto border-b px-4 py-3 lg:border-b-0 lg:p-0"
          >
            {categories.map((c) => (
              <Chip
                key={c.id}
                selected={view === c.id}
                onClick={() => set({ view: c.id })}
              >
                {c.label}
              </Chip>
            ))}
            <Chip selected={combined} onClick={() => set({ view: "combined" })}>
              {t("combined")}
            </Chip>
          </div>
        )}
      </div>

      {empty || !hasEntries ? (
        <div className="flex flex-col items-center gap-2 px-8 py-20 text-center">
          <h2 className="text-lead font-bold">{t("emptyTitle")}</h2>
          <p className="text-body text-muted-foreground">{t("emptyText")}</p>
        </div>
      ) : options.tab === "rounds" || !placings ? (
        <RoundTableView table={table} info={info} combined={combined} />
      ) : (
        <ProgressionChart
          key={view}
          progression={placings}
          rows={table.rows as readonly RoundTableRow[]}
          info={info}
          combined={combined}
          finished={finished}
          picked={picked[view] ?? null}
          onPick={(slots) => setPicked((p) => ({ ...p, [view]: slots }))}
        />
      )}
    </div>
  );
}
