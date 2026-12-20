"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ScoreButton } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type GroupView = {
  key: string;
  categoryId: string;
  category: string;
  tournamentId: string;
  entries: { id: string; name: string; points: number; basePoints: number }[];
  shootoff: null | {
    id: string;
    round: number;
    complete: boolean;
    /** Everyone is still tied after the complete round: shoot another round. */
    canRepeat: boolean;
    lineLabels: string[];
    members: {
      entryId: string;
      name: string;
      shots: { id: string; position: number; hit: boolean }[];
    }[];
  };
};

export function ShootoffPanel({ group }: { group: GroupView }) {
  const t = useTranslations("Score");
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  // Stay disabled until the refreshed data has arrived, so a quick second tap cannot use stale positions.
  const busy = writing || refreshing;
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();
  const so = group.shootoff;

  async function run(
    fn: () => PromiseLike<{ error: { message: string } | null }>,
  ) {
    setWriting(true);
    setError(null);
    const { error: e } = await fn();
    setWriting(false);
    if (e) {
      const code = e.message.match(/^([a-z_]+)(?::|$)/)?.[1];
      setError(
        code && t.has(`errors.${code}`)
          ? t(`errors.${code}`)
          : t("errors.error"),
      );
    }
    startRefresh(() => router.refresh());
  }

  const start = () =>
    run(() =>
      supabase.rpc("create_shootoff", {
        p_category: group.categoryId,
        p_entries: group.entries.map((e) => e.id),
        p_base_totals: Object.fromEntries(
          group.entries.map((e) => [e.id, e.basePoints]),
        ),
      }),
    );
  const repeat = () =>
    run(() => supabase.rpc("add_shootoff_round", { p_shootoff: so!.id }));
  const record = (entryId: string, position: number, hit: boolean) =>
    run(() =>
      supabase.from("shootoff_shots").insert({
        tournament_id: group.tournamentId,
        shootoff_id: so!.id,
        round_number: so!.round,
        entry_id: entryId,
        position,
        hit,
      }),
    );
  const undo = (shotId: string) =>
    run(() =>
      supabase
        .from("shootoff_shots")
        .update({ voided_at: new Date().toISOString() })
        .eq("id", shotId),
    );

  return (
    <section className="flex flex-col gap-3">
      <div className="rounded-lg bg-warn-soft p-4 text-warn-text">
        <h2 className="text-body font-bold">
          {group.category} · {t("tieBanner", { n: group.entries.length })}
        </h2>
        <p className="text-label">
          {t("tiedOn", { n: group.entries[0]?.points ?? 0 })}
        </p>
      </div>

      {!so ? (
        <>
          <p className="text-body">
            {group.entries.map((e) => e.name).join(", ")}
          </p>
          <Button size="primary" disabled={busy} onClick={start}>
            {t("startShootoff")}
          </Button>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-label font-semibold text-muted-foreground">
            {t("shootoffRound", { n: so.round })}
          </p>
          {so.members.map((m) => {
            const live = m.shots.sort((a, b) => a.position - b.position);
            const next = so.lineLabels.findIndex(
              (_, i) => !live.some((s) => s.position === i + 1),
            );
            const last = live[live.length - 1];
            return (
              <div
                key={m.entryId}
                className="flex flex-col gap-3 rounded-lg border-[1.5px] p-4"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-lead font-semibold">{m.name}</span>
                  <span className="text-label text-muted-foreground">
                    {so.lineLabels
                      .map((label, i) => {
                        const s = live.find((x) => x.position === i + 1);
                        return `${label}${s ? (s.hit ? " ✓" : " ✗") : ""}`;
                      })
                      .join(" · ")}
                  </span>
                </div>
                {next >= 0 && (
                  <div className="flex gap-3">
                    <ScoreButton
                      kind="hit"
                      size="compact"
                      disabled={busy}
                      onClick={() => record(m.entryId, next + 1, true)}
                    >
                      {t("hit")} · {so.lineLabels[next]}
                    </ScoreButton>
                    <ScoreButton
                      kind="miss"
                      size="compact"
                      disabled={busy}
                      onClick={() => record(m.entryId, next + 1, false)}
                    >
                      {t("miss")}
                    </ScoreButton>
                  </div>
                )}
                {last && (
                  <Button
                    variant="outline"
                    size="touch"
                    disabled={busy}
                    onClick={() => undo(last.id)}
                  >
                    {t("undo")}
                  </Button>
                )}
              </div>
            );
          })}
          {so.canRepeat && (
            <Button size="primary" disabled={busy} onClick={repeat}>
              {t("anotherRound")}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-miss-soft p-3 text-label font-semibold text-miss"
        >
          {error}
        </p>
      )}
    </section>
  );
}
