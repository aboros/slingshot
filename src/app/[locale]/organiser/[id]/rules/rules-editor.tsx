"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  ALL_TARGETS,
  SIZE_TARGETS,
  SPECIAL_TARGETS,
  targetLabel,
  type RoundInput,
} from "@/lib/targets";
import { saveRules, type RulesState } from "../../actions";

const initial: RulesState = { status: "idle" };

export function RulesEditor({
  categoryId,
  initialPoints,
  initialRounds,
  wsaAllowed,
  disabled,
}: {
  categoryId: string;
  initialPoints: Record<number, number>;
  initialRounds: RoundInput[];
  wsaAllowed: boolean;
  disabled: boolean;
}) {
  const t = useTranslations("Rules");
  const locale = useLocale();
  const [state, action, pending] = useActionState(saveRules, initial);
  const [points, setPoints] = useState<Record<number, number>>(initialPoints);
  const [rounds, setRounds] = useState<RoundInput[]>(initialRounds);

  const setRound = (i: number, patch: Partial<RoundInput>) =>
    setRounds((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <input
        type="hidden"
        name="rules"
        value={JSON.stringify({ points, rounds })}
      />

      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="font-medium">{t("points")}</legend>
        <p className="text-sm text-muted-foreground">{t("pointsHint")}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ALL_TARGETS.map((target) => (
            <label key={target} className="flex flex-col gap-1 text-sm">
              {targetLabel(target)}
              <Input
                type="number"
                min={0}
                max={1000}
                inputMode="numeric"
                value={points[target] ?? 0}
                onChange={(e) =>
                  setPoints({
                    ...points,
                    [target]: Math.max(
                      0,
                      Math.floor(Number(e.target.value) || 0),
                    ),
                  })
                }
              />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={disabled}>
        <legend className="font-medium">{t("rounds")}</legend>
        {rounds.map((r, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{t("roundN", { n: i + 1 })}</span>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  {t("multiplier")}
                  <NativeSelect
                    value={r.multiplier}
                    onChange={(e) =>
                      setRound(i, {
                        multiplier: Number(e.target.value) as 1 | 2 | 3,
                      })
                    }
                    className="w-20"
                  >
                    <option value={1}>×1</option>
                    <option value={2}>×2</option>
                    <option value={3}>×3</option>
                  </NativeSelect>
                </label>
                {wsaAllowed && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={r.isWsa}
                      onChange={(e) => setRound(i, { isWsa: e.target.checked })}
                    />
                    {t("wsa")}
                  </label>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={rounds.length <= 1}
                  onClick={() => setRounds(rounds.filter((_, k) => k !== i))}
                >
                  {t("removeRound")}
                </Button>
              </div>
            </div>
            <ol className="flex flex-wrap gap-2" aria-label={t("line")}>
              {r.line.map((target, p) => (
                <li key={p}>
                  <button
                    type="button"
                    className="rounded-md border px-2 py-1 text-sm hover:bg-muted"
                    aria-label={t("removeTarget", {
                      n: p + 1,
                      target: targetLabel(target),
                    })}
                    onClick={() =>
                      setRound(i, { line: r.line.filter((_, k) => k !== p) })
                    }
                  >
                    {p + 1}. {targetLabel(target)} ✕
                  </button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t("addTarget")}
              </span>
              {[...SIZE_TARGETS, ...SPECIAL_TARGETS].map((target) => (
                <Button
                  key={target}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={r.line.length >= 100}
                  onClick={() => setRound(i, { line: [...r.line, target] })}
                >
                  {targetLabel(target)}
                </Button>
              ))}
            </div>
            {r.line.length === 0 && (
              <p className="text-sm text-destructive">{t("lineEmpty")}</p>
            )}
          </div>
        ))}
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={rounds.length >= 100}
            onClick={() =>
              setRounds([
                ...rounds,
                {
                  ...rounds[rounds.length - 1],
                  line: [...rounds[rounds.length - 1].line],
                },
              ])
            }
          >
            {t("addRound")}
          </Button>
        </div>
      </fieldset>

      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {t.has(`errors.${state.error}`)
            ? t(`errors.${state.error}`)
            : t("errors.error")}
        </p>
      )}
      {state.status === "saved" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {t("saved")}
        </p>
      )}
      <div>
        <Button
          type="submit"
          disabled={
            disabled || pending || rounds.some((r) => r.line.length === 0)
          }
        >
          {pending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
