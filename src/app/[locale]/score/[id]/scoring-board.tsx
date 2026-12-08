"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { targetLabel } from "@/lib/targets";
import type { BoardConfig } from "@/lib/scoring-data";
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
type Loaded = { shots: ShotRow[]; forfeits: ForfeitRow[] };
type Slot = { entryId: string | null; round: number | null };

const MAX_SLOTS = 3;

/** Stable error code before the colon of a database message. */
const dbErrorCode = (m: string) => m.match(/^([a-z_]+)(?::|$)/)?.[1] ?? null;

/** Renders only in the browser: the slots come from localStorage, which the server cannot see. */
export function ScoringBoard({ config }: { config: BoardConfig }) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return mounted ? <Board config={config} /> : null;
}

function Board({ config }: { config: BoardConfig }) {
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

  const t = useTranslations("Score");
  const update = (i: number, patch: Partial<Slot>) =>
    setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {slots.map((slot, i) => (
          <SlotPanel
            key={`${i}-${slot.entryId}`}
            index={i}
            config={config}
            slot={slot}
            onChange={(p) => update(i, p)}
            onRemove={
              slots.length > 1
                ? () => setSlots((s) => s.filter((_, j) => j !== i))
                : undefined
            }
          />
        ))}
      </div>
      {slots.length < MAX_SLOTS && (
        <div>
          <Button
            variant="outline"
            onClick={() =>
              setSlots((s) => [...s, { entryId: null, round: null }])
            }
          >
            {t("addSlot")}
          </Button>
        </div>
      )}
    </div>
  );
}

function SlotPanel({
  index,
  config,
  slot,
  onChange,
  onRemove,
}: {
  index: number;
  config: BoardConfig;
  slot: Slot;
  onChange: (p: Partial<Slot>) => void;
  onRemove?: () => void;
}) {
  const t = useTranslations("Score");
  const supabase = useMemo(() => createClient(), []);
  const [data, setData] = useState<Loaded | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [query, setQuery] = useState("");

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
      return loaded;
    },
    [fetchEntry],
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
      setMessage({ ok: false, text: t("slotTaken", { name: who }) });
      return;
    }
    if (entry) await load(entry.id);
    setMessage({
      ok: false,
      text: t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.error"),
    });
  }

  async function record(hit: boolean) {
    if (!entry || !round || !data || busy) return;
    const pos = nextPosition(round, data.shots);
    if (pos === null) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.from("shots").insert({
      tournament_id: config.tournamentId,
      entry_id: entry.id,
      round_number: round.number,
      position: pos,
      hit,
    });
    if (error) await fail(error, pos);
    else await load(entry.id);
    setBusy(false);
  }

  async function undo() {
    if (!entry || !round || !data || busy) return;
    const mine = data.shots.filter((s) => s.round === round.number);
    const last = mine.sort((a, b) => b.position - a.position)[0];
    if (!last) return;
    setBusy(true);
    setMessage(null);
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
    setMessage(null);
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
    setMessage(null);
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

  const matches = config.entries
    .filter((e) => e.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 30);
  const heading = t("slot", { n: index + 1 });

  return (
    <section
      aria-label={heading}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{heading}</h2>
        <div className="flex gap-2">
          {entry && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange({ entryId: null, round: null })}
            >
              {t("changeShooter")}
            </Button>
          )}
          {onRemove && (
            <Button variant="ghost" size="sm" onClick={onRemove}>
              {t("removeSlot")}
            </Button>
          )}
        </div>
      </div>

      {!entry ? (
        <div className="flex flex-col gap-2">
          <Input
            aria-label={t("search")}
            placeholder={t("search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {matches.map((e) => (
              <li key={e.id}>
                <Button
                  variant="outline"
                  className="h-12 w-full justify-between text-base"
                  onClick={() => onChange({ entryId: e.id, round: null })}
                >
                  <span>{e.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {
                      config.categories.find((c) => c.id === e.categoryId)
                        ?.label
                    }
                  </span>
                </Button>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="text-sm text-muted-foreground">{t("noMatch")}</li>
            )}
          </ul>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-lg font-medium">{entry.name}</span>
            <span className="text-sm text-muted-foreground">
              {category?.label}
              {total && ` · ${t("points", { n: total.points })}`}
            </span>
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label={t("round")}
          >
            {category?.rounds.map((r) => {
              const done =
                data && isRoundFinished(r, data.shots, data.forfeits);
              return (
                <Button
                  key={r.number}
                  size="sm"
                  variant={r.number === slot.round ? "default" : "outline"}
                  aria-pressed={r.number === slot.round}
                  onClick={() => {
                    setConfirmForfeit(false);
                    setMessage(null);
                    onChange({ round: r.number });
                  }}
                >
                  {t("roundN", { n: r.number })}
                  {done ? " ✓" : ""}
                </Button>
              );
            })}
          </div>

          {round && data && (
            <>
              <ol className="flex flex-wrap gap-1.5" aria-label={t("targets")}>
                {round.targetLine.map((target, p) => {
                  const s = shotsInRound.find((x) => x.position === p + 1);
                  const current = !forfeited && pos === p + 1;
                  return (
                    <li
                      key={p}
                      data-state={
                        s ? (s.hit ? "hit" : "miss") : current ? "next" : "open"
                      }
                      className={
                        "rounded border px-2 py-1 text-sm " +
                        (s?.hit
                          ? "border-green-600 bg-green-100 dark:bg-green-950"
                          : s
                            ? "border-red-600 bg-red-100 dark:bg-red-950"
                            : current
                              ? "border-primary ring-2 ring-primary"
                              : "text-muted-foreground")
                      }
                    >
                      {targetLabel(target)}
                      {s ? (s.hit ? " ✓" : " ✗") : ""}
                    </li>
                  );
                })}
              </ol>

              {forfeited ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">{t("forfeited")}</p>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={undoForfeit}
                  >
                    {t("undoForfeit")}
                  </Button>
                </div>
              ) : finished ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium" role="status">
                    {t("roundDone", {
                      n: roundPoints(round, data.shots, category!.points),
                    })}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={busy}
                      onClick={undo}
                    >
                      {t("undo")}
                    </Button>
                    <Button
                      size="lg"
                      onClick={() => onChange({ entryId: null, round: null })}
                    >
                      {t("nextShooter")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-muted-foreground">
                    {pos !== null &&
                      t("shooting", {
                        target: targetLabel(round.targetLine[pos - 1]),
                        points:
                          (category!.points[round.targetLine[pos - 1]] ?? 0) *
                          round.multiplier,
                      })}
                    {round.multiplier > 1 && ` (×${round.multiplier})`}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      size="lg"
                      className="h-20 bg-green-600 text-xl text-white hover:bg-green-700"
                      disabled={busy}
                      onClick={() => record(true)}
                    >
                      {t("hit")}
                    </Button>
                    <Button
                      size="lg"
                      variant="destructive"
                      className="h-20 text-xl"
                      disabled={busy}
                      onClick={() => record(false)}
                    >
                      {t("miss")}
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={busy || shotsInRound.length === 0}
                      onClick={undo}
                    >
                      {t("undo")}
                    </Button>
                    {shotsInRound.length === 0 && (
                      <Button
                        variant={confirmForfeit ? "destructive" : "outline"}
                        size="lg"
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
        </>
      )}
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm" : "text-sm text-destructive"}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
