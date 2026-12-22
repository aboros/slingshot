"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Chip,
  ChevronLeftIcon,
  CheckIcon,
  ScoreButton,
  ScoreSummary,
  SearchField,
  ShooterRow,
  SlotTile,
  useStatusMessage,
} from "@/components/ds";
import { matchesName } from "@/lib/name-search";
import { createClient } from "@/lib/supabase/client";
import { targetLabel } from "@/lib/targets";
import {
  loadAllForfeits,
  loadAllShots,
  progressOf,
  type BoardConfig,
  type EntryProgress,
} from "@/lib/scoring-data";
import { useLiveData } from "@/lib/use-live-data";
import {
  computeEntryStats,
  isRoundFinished,
  nextPosition,
  nextUnfinishedRound,
  roundPoints,
  type Forfeit,
  type Shot,
} from "@/rules";

type ShotRow = Shot & { id: string; scoredBy: string | null };
type ForfeitRow = Forfeit & { id: string; createdBy: string | null };
type Loaded = {
  shots: ShotRow[];
  forfeits: ForfeitRow[];
  /** False if a request failed: the rows are then incomplete. */
  ok: boolean;
};
type Slot = { entryId: string | null; round: number | null };
/** Every live row of the tournament, as the shooter list needs it. */
type ListData = {
  shots: Awaited<ReturnType<typeof loadAllShots>>;
  forfeits: Awaited<ReturnType<typeof loadAllForfeits>>;
};

async function loadListData(
  supabase: ReturnType<typeof createClient>,
  tournamentId: string,
): Promise<ListData> {
  const [shots, forfeits] = await Promise.all([
    loadAllShots(supabase, tournamentId),
    loadAllForfeits(supabase, tournamentId),
  ]);
  return { shots, forfeits };
}

const MAX_SLOTS = 3;

/** Stable error code before the colon of a database message. */
const dbErrorCode = (m: string) => m.match(/^([a-z_]+)(?::|$)/)?.[1] ?? null;

/** Renders only in the browser: the slots come from localStorage, which the server cannot see. */
export function ScoringBoard({
  config,
  progress,
}: {
  config: BoardConfig;
  progress: Record<string, EntryProgress>;
}) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return mounted ? <Board config={config} progress={progress} /> : null;
}

function Board({
  config,
  progress: initialProgress,
}: {
  config: BoardConfig;
  progress: Record<string, EntryProgress>;
}) {
  const router = useRouter();
  const storeKey = `score-slots-${config.tournamentId}`;
  const [slots, setSlots] = useState<Slot[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (
        Array.isArray(saved) &&
        saved.length >= 1 &&
        saved.length <= MAX_SLOTS
      )
        return saved;
    } catch {
      /* ignore a corrupt value */
    }
    return [{ entryId: null, round: null }];
  });

  useEffect(() => {
    localStorage.setItem(storeKey, JSON.stringify(slots));
  }, [slots, storeKey]);

  // The server's progress shows until the first load in the browser; after
  // that the list follows every device through Realtime.
  const { data: live, update: updateLive } = useLiveData<ListData | null>({
    tournamentId: config.tournamentId,
    channel: "scoring",
    initial: null,
    load: loadListData,
    keys: ["shots", "forfeits"],
  });
  const progress = useMemo(
    () =>
      live ? progressOf(config, live.shots, live.forfeits) : initialProgress,
    [config, live, initialProgress],
  );
  // This device's own writes show at once, without waiting for Realtime.
  const onLoaded = useCallback(
    (entryId: string, loaded: Loaded) =>
      updateLive(
        (d) =>
          d && {
            shots: [
              ...d.shots.filter((s) => s.entry_id !== entryId),
              ...loaded.shots.map((s) => ({
                id: s.id,
                entry_id: s.entryId,
                round_number: s.round,
                position: s.position,
                hit: s.hit,
              })),
            ],
            forfeits: [
              ...d.forfeits.filter((f) => f.entry_id !== entryId),
              ...loaded.forfeits.map((f) => ({
                id: f.id,
                entry_id: f.entryId,
                round_number: f.round,
              })),
            ],
          },
      ),
    [updateLive],
  );

  const t = useTranslations("Score");
  const [active, setActive] = useState(0);
  const current = Math.min(active, slots.length - 1);
  const update = (i: number, patch: Partial<Slot>) =>
    setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="flex flex-col gap-4">
      {slots.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group">
          {slots.map((slot, i) => (
            <Chip key={i} selected={i === current} onClick={() => setActive(i)}>
              {t("slot", { n: i + 1 })}
              {slot.entryId && <CheckIcon className="size-4" aria-hidden />}
            </Chip>
          ))}
        </div>
      )}
      <SlotPanel
        key={`${current}-${slots[current].entryId}`}
        index={current}
        config={config}
        progress={progress}
        onLoaded={onLoaded}
        slot={slots[current]}
        onChange={(p) => {
          // Back at the list: re-read the server so the page notices a
          // tournament that is no longer live.
          if (p.entryId === null) router.refresh();
          update(current, p);
        }}
        onRemove={
          slots.length > 1
            ? () => {
                setSlots((s) => s.filter((_, j) => j !== current));
                setActive(0);
              }
            : undefined
        }
      />
      {slots.length < MAX_SLOTS && (
        <Button
          variant="ghost"
          size="touch"
          className="self-start"
          onClick={() => {
            setSlots((s) => [...s, { entryId: null, round: null }]);
            setActive(slots.length);
          }}
        >
          {t("addSlot")}
        </Button>
      )}
    </div>
  );
}

function SlotPanel({
  index,
  config,
  progress,
  slot,
  onChange,
  onRemove,
  onLoaded,
}: {
  index: number;
  config: BoardConfig;
  progress: Record<string, EntryProgress>;
  slot: Slot;
  onChange: (p: Partial<Slot>) => void;
  onRemove?: () => void;
  onLoaded: (entryId: string, loaded: Loaded) => void;
}) {
  const t = useTranslations("Score");
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<Loaded | null>(null);
  const { show } = useStatusMessage();
  const [busy, setBusy] = useState(false);
  // Which button started the running shot write (shown as a spinner on it).
  const [saving, setSaving] = useState<"hit" | "miss" | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"todo" | "done">("todo");

  const entry = config.entries.find((e) => e.id === slot.entryId) ?? null;
  const category = entry
    ? config.categories.find((c) => c.id === entry.categoryId)
    : undefined;

  const fetchEntry = useCallback(
    async (entryId: string): Promise<Loaded> => {
      const [s, f] = await Promise.all([
        supabase
          .from("shots")
          .select("id, entry_id, round_number, position, hit, scored_by")
          .eq("entry_id", entryId)
          .is("voided_at", null)
          .limit(1000),
        supabase
          .from("forfeits")
          .select("id, entry_id, round_number, created_by")
          .eq("entry_id", entryId)
          .is("voided_at", null),
      ]);
      const loaded: Loaded = {
        ok: !s.error && !f.error,
        shots: (s.data ?? []).map((r) => ({
          id: r.id,
          entryId: r.entry_id,
          round: r.round_number,
          position: r.position,
          hit: r.hit,
          scoredBy: r.scored_by,
        })),
        forfeits: (f.data ?? []).map((r) => ({
          id: r.id,
          entryId: r.entry_id,
          round: r.round_number,
          createdBy: r.created_by,
        })),
      };
      return loaded;
    },
    [supabase],
  );
  const load = useCallback(
    async (entryId: string) => {
      const loaded = await fetchEntry(entryId);
      setData(loaded);
      if (loaded.ok) onLoaded(entryId, loaded);
      return loaded;
    },
    [fetchEntry, onLoaded],
  );

  // Re-read the shooter whenever the slot's shooter changes.
  useEffect(() => {
    if (!slot.entryId) return;
    let cancelled = false;
    fetchEntry(slot.entryId).then((loaded) => {
      if (cancelled) return;
      setData(loaded);
      if (!category) return;
      if (slot.round === null) {
        const next = nextUnfinishedRound(
          category.rounds,
          loaded.shots,
          loaded.forfeits,
        );
        onChange({ round: next ?? category.rounds[0]?.number ?? null });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.entryId, fetchEntry]);

  async function nameOf(userId: string | null): Promise<string> {
    if (!userId) return t("someone");
    if (userId === config.userId) return t("you");
    const { data: names } = await supabase.rpc("tournament_user_names", {
      p_tournament: config.tournamentId,
      p_ids: [userId],
    });
    return names?.[0]?.display_name ?? t("someone");
  }

  async function fail(error: { code?: string; message: string }, pos?: number) {
    const code = dbErrorCode(error.message);
    if (error.code === "23505" && entry && slot.round !== null) {
      const fresh = await load(entry.id);
      const taken = fresh.shots.find(
        (s) => s.round === slot.round && s.position === pos,
      );
      const who = await nameOf(taken?.scoredBy ?? null);
      show({ tone: "error", message: t("slotTaken", { name: who }) });
      return;
    }
    if (entry) await load(entry.id);
    show({
      tone: "error",
      message: t.has(`errors.${code}`)
        ? t(`errors.${code}`)
        : t("errors.error"),
    });
  }

  async function record(hit: boolean) {
    if (!entry || !round || !data || busy) return;
    const pos = nextPosition(round, data.shots);
    if (pos === null) return;
    setBusy(true);
    setSaving(hit ? "hit" : "miss");

    const { error } = await supabase.from("shots").insert({
      tournament_id: config.tournamentId,
      entry_id: entry.id,
      round_number: round.number,
      position: pos,
      hit,
    });
    if (error) await fail(error, pos);
    else await load(entry.id);
    setSaving(null);
    setBusy(false);
  }

  async function undo() {
    if (!entry || !round || !data || busy) return;
    const mine = data.shots.filter((s) => s.round === round.number);
    const last = mine.sort((a, b) => b.position - a.position)[0];
    if (!last) return;
    setBusy(true);

    const { error } = await supabase
      .from("shots")
      .update({ voided_at: new Date().toISOString() })
      .eq("id", last.id);
    if (error) await fail(error);
    else await load(entry.id);
    setBusy(false);
  }

  async function forfeit() {
    if (!entry || !round || busy) return;
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      return;
    }
    setConfirmForfeit(false);
    setBusy(true);

    const { error } = await supabase.from("forfeits").insert({
      tournament_id: config.tournamentId,
      entry_id: entry.id,
      round_number: round.number,
    });
    if (error) await fail(error);
    else await load(entry.id);
    setBusy(false);
  }

  async function undoForfeit() {
    if (!entry || !forfeited || busy) return;
    setBusy(true);

    const { error } = await supabase
      .from("forfeits")
      .update({ voided_at: new Date().toISOString() })
      .eq("id", forfeited.id);
    if (error) await fail(error);
    else await load(entry.id);
    setBusy(false);
  }

  const round = category?.rounds.find((r) => r.number === slot.round) ?? null;
  const forfeited =
    data && round
      ? (data.forfeits.find((f) => f.round === round.number) ?? null)
      : null;
  const pos = data && round ? nextPosition(round, data.shots) : null;
  const shotsInRound =
    data && round ? data.shots.filter((s) => s.round === round.number) : [];
  const finished =
    data && round ? isRoundFinished(round, data.shots, data.forfeits) : false;
  const total =
    data && category && entry
      ? computeEntryStats(
          { entryId: entry.id, shots: data.shots, forfeits: data.forfeits },
          category.rounds,
          category.points,
        )
      : null;

  const heading = t("slot", { n: index + 1 });
  const roundsTotal = category?.rounds.length ?? 0;
  const roundIndex =
    category && round
      ? category.rounds.findIndex((r) => r.number === round.number) + 1
      : 0;

  // --- Pick a shooter.
  if (!entry) {
    const isDone = (e: BoardConfig["entries"][number]) => {
      const cat = config.categories.find((c) => c.id === e.categoryId);
      return (
        !!cat &&
        cat.rounds.length > 0 &&
        (progress[e.id]?.rounds ?? 0) >= cat.rounds.length
      );
    };
    const todo = config.entries.filter((e) => !isDone(e));
    const done = config.entries.filter(isDone);
    const matches = (tab === "done" ? done : todo)
      .filter((e) => matchesName(query, e.name))
      .slice(0, 100);
    return (
      <section aria-label={heading} className="flex flex-col gap-4">
        <h2 className="text-lead font-bold">{t("pickTitle")}</h2>
        <SearchField
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Chip selected={tab === "todo"} onClick={() => setTab("todo")}>
            {t("toShoot", { n: todo.length })}
          </Chip>
          <Chip selected={tab === "done"} onClick={() => setTab("done")}>
            {t("doneTab", { n: done.length })}
          </Chip>
        </div>
        <ul className="flex flex-col gap-3">
          {matches.map((e) => {
            const cat = config.categories.find((c) => c.id === e.categoryId);
            const finishedAll = isDone(e);
            return (
              <li key={e.id}>
                <button
                  type="button"
                  className="block w-full text-left"
                  onClick={() => onChange({ entryId: e.id, round: null })}
                >
                  <ShooterRow
                    name={e.name}
                    meta={
                      finishedAll
                        ? t("doneMeta", {
                            category: cat?.label ?? "",
                            n: progress[e.id]?.points ?? 0,
                          })
                        : cat?.label
                    }
                    progress={progress[e.id]?.rounds ?? 0}
                    total={cat?.rounds.length ?? 0}
                    done={finishedAll}
                    doneLabel={t("done")}
                  />
                </button>
              </li>
            );
          })}
          {matches.length === 0 && (
            <li className="text-body text-muted-foreground">{t("noMatch")}</li>
          )}
        </ul>
        {onRemove && (
          <Button variant="ghost" size="touch" onClick={onRemove}>
            {t("removeSlot")}
          </Button>
        )}
      </section>
    );
  }

  const next =
    category && data
      ? nextUnfinishedRound(category.rounds, data.shots, data.forfeits)
      : null;
  const changeShooter = () => onChange({ entryId: null, round: null });

  // --- Round finished.
  if (round && data && category && finished && !forfeited) {
    return (
      <section aria-label={heading} className="flex flex-col gap-6 pt-4">
        <div
          role="status"
          className="flex flex-col items-center gap-3 text-center"
        >
          <div className="flex size-24 items-center justify-center rounded-pill bg-hit-soft text-hit">
            <CheckIcon className="size-12" strokeWidth={3} />
          </div>
          <h2 className="text-heading font-bold">
            {t("roundFinished", { n: round.number })}
          </h2>
          <p className="text-body text-muted-foreground">
            {t("scored", { name: entry.name })}
          </p>
          <p className="font-mono text-[72px] leading-none font-bold">
            {roundPoints(round, data.shots, category.points)}
          </p>
          <p className="text-label text-muted-foreground">
            {t("totalLine", {
              points: total?.points ?? 0,
              done: total?.roundsFinished ?? 0,
              total: roundsTotal,
            })}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {next !== null ? (
            <Button
              size="primary"
              onClick={() => {
                onChange({ round: next });
              }}
            >
              {t("nextRound", { n: next })}
            </Button>
          ) : (
            <Button size="primary" onClick={changeShooter}>
              {t("nextShooter")}
            </Button>
          )}
          {next !== null && (
            <Button variant="outline" size="touch" onClick={changeShooter}>
              {t("changeShooter")}
            </Button>
          )}
          <Button variant="ghost" size="touch" disabled={busy} onClick={undo}>
            {t("undo")}
          </Button>
        </div>
      </section>
    );
  }

  // --- Shooting.
  return (
    <section aria-label={heading} className="flex flex-col gap-4">
      <div className="-mx-2 flex items-center gap-1">
        <button
          type="button"
          aria-label={t("changeShooter")}
          onClick={changeShooter}
          className="flex size-touch items-center justify-center rounded-pill"
        >
          <ChevronLeftIcon strokeWidth={2.2} />
        </button>
        <span className="flex-1 text-label text-muted-foreground">
          {heading}
        </span>
        {onRemove && (
          <Button variant="ghost" size="touch" onClick={onRemove}>
            {t("removeSlot")}
          </Button>
        )}
      </div>

      <ScoreSummary
        className="px-0 pt-0"
        name={entry.name}
        meta={t("roundOf", {
          category: category?.label ?? "",
          n: roundIndex,
          total: roundsTotal,
        })}
        points={total ? total.points : "–"}
        unit={t("pointsUnit")}
      />

      <div
        className="-mx-4 flex gap-2 overflow-x-auto px-4"
        role="group"
        aria-label={t("round")}
      >
        {category?.rounds.map((r) => {
          const roundDone =
            data && isRoundFinished(r, data.shots, data.forfeits);
          return (
            <Chip
              key={r.number}
              shape="tab"
              selected={r.number === slot.round}
              aria-label={
                roundDone
                  ? t("roundNDone", { n: r.number })
                  : t("roundN", { n: r.number })
              }
              onClick={() => {
                setConfirmForfeit(false);

                onChange({ round: r.number });
              }}
            >
              {t("roundShort", { n: r.number })}
              {roundDone && <CheckIcon className="size-4" strokeWidth={3} />}
            </Chip>
          );
        })}
      </div>

      {round && data && (
        <>
          <ol className="flex flex-wrap gap-2" aria-label={t("targets")}>
            {round.targetLine.map((target, p) => {
              const s = shotsInRound.find((x) => x.position === p + 1);
              const isNext = !forfeited && pos === p + 1;
              const state = s
                ? s.hit
                  ? "done"
                  : "miss"
                : isNext
                  ? "now"
                  : "next";
              return (
                <li
                  key={p}
                  data-state={
                    s ? (s.hit ? "hit" : "miss") : isNext ? "next" : "open"
                  }
                  className="flex min-w-20 flex-1"
                >
                  <SlotTile state={state}>
                    {targetLabel(target)}
                    <span className="sr-only">
                      {s
                        ? s.hit
                          ? t("hit")
                          : t("miss")
                        : isNext
                          ? t("slotNext")
                          : ""}
                    </span>
                  </SlotTile>
                </li>
              );
            })}
          </ol>

          {forfeited ? (
            <div className="flex flex-col gap-3">
              <p
                role="status"
                className="rounded-lg bg-warn-soft p-4 text-body font-semibold text-warn-text"
              >
                {t("forfeited")}
              </p>
              <Button
                variant="outline"
                size="touch"
                disabled={busy}
                onClick={undoForfeit}
              >
                {t("undoForfeit")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-body text-muted-foreground">
                {pos !== null &&
                  t("shooting", {
                    target: targetLabel(round.targetLine[pos - 1]),
                    points:
                      (category!.points[round.targetLine[pos - 1]] ?? 0) *
                      round.multiplier,
                  })}
                {round.multiplier > 1 && ` (×${round.multiplier})`}
              </p>
              <p role="status" className="sr-only">
                {saving && t("saving")}
              </p>
              <div className="flex gap-3">
                <ScoreButton
                  kind="hit"
                  loading={saving === "hit"}
                  disabled={busy}
                  onClick={() => record(true)}
                >
                  {t("hit")}
                </ScoreButton>
                <ScoreButton
                  kind="miss"
                  loading={saving === "miss"}
                  disabled={busy}
                  onClick={() => record(false)}
                >
                  {t("miss")}
                </ScoreButton>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  size="touch"
                  className={shotsInRound.length === 0 ? "" : "col-span-2"}
                  disabled={busy || shotsInRound.length === 0}
                  onClick={undo}
                >
                  {t("undo")}
                </Button>
                {shotsInRound.length === 0 && (
                  <Button
                    variant={confirmForfeit ? "danger-outline" : "outline"}
                    size="touch"
                    disabled={busy}
                    onClick={forfeit}
                  >
                    {confirmForfeit ? t("forfeitConfirm") : t("forfeit")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
