"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ActionBar,
  Accordion,
  Badge,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronUpIcon,
  CrossIcon,
  Stepper,
  Toggle,
  fieldControlClass,
  SaveBar,
} from "@/components/ds";
import { Button } from "@/components/ui/button";
import {
  ALL_TARGETS,
  SIZE_TARGETS,
  SPECIAL_TARGETS,
  targetLabel,
  type RoundInput,
} from "@/lib/targets";
import { saveRules, type RulesState } from "../../actions";

const initial: RulesState = { status: "idle" };

/** Highest score a round can give: every target hit, times the multiplier. */
export function maxPoints(
  r: RoundInput,
  points: Record<number, number>,
): number {
  return r.line.reduce((sum, t) => sum + (points[t] ?? 0), 0) * r.multiplier;
}

/**
 * A text input, not `type="number"`: while it has focus it shows what was typed,
 * so it can be empty (worth 0) and never keeps a leading zero (issue #62).
 */
function PointsInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      inputMode="numeric"
      className={fieldControlClass}
      value={draft ?? String(value)}
      onChange={(e) => {
        const typed = e.target.value;
        // Anything but a whole number from 0 to 1000 is not accepted.
        if (!/^\d*$/.test(typed) || Number(typed) > 1000) return;
        setDraft(typed.replace(/^0+(?=\d)/, ""));
        onChange(Number(typed));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** A target without stored points is worth 0, so both compare as equal. */
function snapshot(points: Record<number, number>, rounds: RoundInput[]) {
  return JSON.stringify({
    points: ALL_TARGETS.map((target) => points[target] ?? 0),
    rounds,
  });
}

export function RulesEditor({
  categoryId,
  categoryLabel,
  initialPoints,
  initialRounds,
  wsaAllowed,
  disabled,
}: {
  categoryId: string;
  categoryLabel: string;
  initialPoints: Record<number, number>;
  initialRounds: RoundInput[];
  wsaAllowed: boolean;
  disabled: boolean;
}) {
  const t = useTranslations("Rules");
  const locale = useLocale();
  const [state, action] = useActionState(saveRules, initial);
  const [points, setPoints] = useState<Record<number, number>>(initialPoints);
  const [rounds, setRounds] = useState<RoundInput[]>(initialRounds);
  // What is saved: the save bar shows while the edits differ from it. After a
  // successful save the edits become the new baseline.
  const [baseline, setBaseline] = useState({
    points: initialPoints,
    rounds: initialRounds,
  });
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state.status === "saved") setBaseline({ points, rounds });
  }
  const dirty =
    snapshot(points, rounds) !== snapshot(baseline.points, baseline.rounds);
  // The round editor works on a draft; Done applies it, Cancel drops it.
  const [editing, setEditing] = useState<{
    index: number;
    draft: RoundInput;
    isNew: boolean;
  } | null>(null);

  const open = (index: number, isNew = false) =>
    setEditing({
      index,
      isNew,
      draft: { ...rounds[index], line: [...rounds[index].line] },
    });

  if (editing) {
    const { draft, index } = editing;
    const patch = (p: Partial<RoundInput>) =>
      setEditing({ ...editing, draft: { ...draft, ...p } });
    const move = (p: number, d: -1 | 1) => {
      const line = [...draft.line];
      [line[p], line[p + d]] = [line[p + d], line[p]];
      patch({ line });
    };
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={t("cancel")}
            className="-ml-2 flex size-touch items-center justify-center"
            onClick={() => {
              if (editing.isNew)
                setRounds(rounds.filter((_, k) => k !== index));
              setEditing(null);
            }}
          >
            <ChevronLeftIcon strokeWidth={2.2} />
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 className="text-[18px] leading-6 font-bold">
              {t("roundN", { n: index + 1 })}
            </h2>
            <p className="text-label text-muted-foreground">{categoryLabel}</p>
          </div>
          <Badge tone="open">
            {t("maxPts", { n: maxPoints(draft, points) })}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-body font-semibold">{t("multiplier")}</span>
            <span className="text-label text-muted-foreground">
              {t("multiplierHint")}
            </span>
          </div>
          <Stepper
            value={`×${draft.multiplier}`}
            decreaseLabel={t("multiplierDown")}
            increaseLabel={t("multiplierUp")}
            onDecrease={() =>
              patch({
                multiplier: Math.max(1, draft.multiplier - 1) as 1 | 2 | 3,
              })
            }
            onIncrease={() =>
              patch({
                multiplier: Math.min(3, draft.multiplier + 1) as 1 | 2 | 3,
              })
            }
          />
        </div>

        {wsaAllowed && (
          <label className="flex min-h-touch items-center justify-between gap-3">
            <span className="flex flex-col">
              <span className="text-body font-semibold">{t("wsa")}</span>
              <span className="text-label text-muted-foreground">
                {t("wsaHint")}
              </span>
            </span>
            <Toggle
              checked={draft.isWsa}
              onChange={(e) => patch({ isWsa: e.target.checked })}
            />
          </label>
        )}

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-lead font-bold">{t("targetsInOrder")}</h3>
            <span className="text-label text-muted-foreground">
              {t("targetsCount", { n: draft.line.length })}
            </span>
          </div>
          <ol className="flex flex-col gap-2" aria-label={t("line")}>
            {draft.line.map((target, p) => (
              <li
                key={p}
                className="flex min-h-hit items-center gap-2 rounded-xl border-[1.5px] px-3"
              >
                <span className="w-5 font-mono text-label text-muted-foreground">
                  {p + 1}
                </span>
                <span className="flex-1 text-body font-semibold">
                  {targetLabel(target)}
                </span>
                <span className="text-label text-muted-foreground">
                  {t("ptsN", { n: (points[target] ?? 0) * draft.multiplier })}
                </span>
                <button
                  type="button"
                  className="flex size-touch items-center justify-center disabled:opacity-30"
                  aria-label={t("moveUp", { target: targetLabel(target) })}
                  disabled={p === 0}
                  onClick={() => move(p, -1)}
                >
                  <ChevronUpIcon />
                </button>
                <button
                  type="button"
                  className="flex size-touch items-center justify-center disabled:opacity-30"
                  aria-label={t("moveDown", { target: targetLabel(target) })}
                  disabled={p === draft.line.length - 1}
                  onClick={() => move(p, 1)}
                >
                  <ChevronDownIcon />
                </button>
                <button
                  type="button"
                  className="flex size-touch items-center justify-center text-miss"
                  aria-label={t("removeTarget", {
                    n: p + 1,
                    target: targetLabel(target),
                  })}
                  onClick={() =>
                    patch({ line: draft.line.filter((_, k) => k !== p) })
                  }
                >
                  <CrossIcon />
                </button>
              </li>
            ))}
          </ol>
          {draft.line.length === 0 && (
            <p className="text-label text-miss">{t("lineEmpty")}</p>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-lead font-bold">{t("addTarget")}</h3>
          <div className="flex flex-wrap gap-2">
            {[...SIZE_TARGETS, ...SPECIAL_TARGETS].map((target) => (
              <Button
                key={target}
                type="button"
                variant="outline"
                size="touch"
                className="min-w-20"
                disabled={draft.line.length >= 100}
                onClick={() => patch({ line: [...draft.line, target] })}
              >
                {targetLabel(target)}
              </Button>
            ))}
          </div>
          <p className="text-label text-muted-foreground">
            {t("pointsHintRound")}
          </p>
        </section>

        {rounds.length > 1 && (
          <Button
            type="button"
            variant="danger-outline"
            size="touch"
            onClick={() => {
              setRounds(rounds.filter((_, k) => k !== index));
              setEditing(null);
            }}
          >
            {t("removeRound")}
          </Button>
        )}

        <ActionBar className="sticky bottom-0 -mx-4 -mb-4">
          <Button
            type="button"
            variant="outline"
            size="primary"
            className="flex-1"
            onClick={() => {
              if (editing.isNew)
                setRounds(rounds.filter((_, k) => k !== index));
              setEditing(null);
            }}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            size="primary"
            className="flex-1"
            disabled={draft.line.length === 0}
            onClick={() => {
              setRounds(rounds.map((r, k) => (k === index ? draft : r)));
              setEditing(null);
            }}
          >
            {t("done")}
          </Button>
        </ActionBar>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <input
        type="hidden"
        name="rules"
        value={JSON.stringify({ points, rounds })}
      />

      <h3 className="text-label font-semibold text-muted-foreground">
        {t("roundsCount", { n: rounds.length })}
      </h3>
      <ul className="flex flex-col gap-3">
        {rounds.map((r, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => open(i)}
              className="flex min-h-hit w-full items-center gap-3 rounded-2xl border-[1.5px] px-4 text-left disabled:opacity-60"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body font-bold">
                  {t("roundShort", { n: i + 1 })}
                </span>
                <span className="text-label text-muted-foreground">
                  {r.line.map((x) => (x > 100 ? `S${x - 100}` : x)).join("-")}
                  {" · ×"}
                  {r.multiplier} · {t("targetsCount", { n: r.line.length })}
                </span>
              </span>
              {r.isWsa && <Badge tone="open">WSA</Badge>}
              <span aria-hidden="true">›</span>
              <span className="sr-only">{t("editRound", { n: i + 1 })}</span>
            </button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        size="touch"
        disabled={disabled || rounds.length >= 100}
        onClick={() => {
          const next = [
            ...rounds,
            {
              ...rounds[rounds.length - 1],
              line: [...rounds[rounds.length - 1].line],
            },
          ];
          setRounds(next);
          setEditing({
            index: next.length - 1,
            isNew: true,
            draft: { ...next[next.length - 1] },
          });
        }}
      >
        {t("addRound")}
      </Button>

      <Accordion title={t("points")} subtitle={t("pointsHint")}>
        <fieldset className="grid grid-cols-3 gap-3 pt-1" disabled={disabled}>
          {ALL_TARGETS.map((target) => (
            <label
              key={target}
              className="flex flex-col gap-1 text-label font-semibold"
            >
              {targetLabel(target)}
              <PointsInput
                value={points[target] ?? 0}
                onChange={(n) => setPoints({ ...points, [target]: n })}
              />
            </label>
          ))}
        </fieldset>
      </Accordion>

      <SaveBar
        dirty={dirty}
        error={
          state.status === "error"
            ? t.has(`errors.${state.error}`)
              ? t(`errors.${state.error}`)
              : t("errors.error")
            : null
        }
        savedSignal={state.status === "saved" ? state : undefined}
        saveDisabled={disabled || rounds.some((r) => r.line.length === 0)}
        onDiscard={() => {
          setPoints(baseline.points);
          setRounds(baseline.rounds);
        }}
      />
    </form>
  );
}
