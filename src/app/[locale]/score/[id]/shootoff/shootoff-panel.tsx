"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">
        {group.category} · {t("tiedOn", { n: group.entries[0]?.points ?? 0 })}
      </h2>
      <p className="text-sm">{group.entries.map((e) => e.name).join(", ")}</p>

      {!so ? (
        <div>
          <Button size="lg" disabled={busy} onClick={start}>
            {t("startShootoff")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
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
                className="flex flex-col gap-2 rounded border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-sm">
                    {so.lineLabels
                      .map((label, i) => {
                        const s = live.find((x) => x.position === i + 1);
                        return `${label}${s ? (s.hit ? " ✓" : " ✗") : ""}`;
                      })
                      .join(" · ")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {next >= 0 && (
                    <>
                      <Button
                        className="h-14 bg-green-600 px-6 text-white hover:bg-green-700"
                        disabled={busy}
                        onClick={() => record(m.entryId, next + 1, true)}
                      >
                        {t("hit")} · {so.lineLabels[next]}
                      </Button>
                      <Button
                        variant="destructive"
                        className="h-14 px-6"
                        disabled={busy}
                        onClick={() => record(m.entryId, next + 1, false)}
                      >
                        {t("miss")}
                      </Button>
                    </>
                  )}
                  {last && (
                    <Button
                      variant="outline"
                      className="h-14"
                      disabled={busy}
                      onClick={() => undo(last.id)}
                    >
                      {t("undo")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {so.canRepeat && (
            <div>
              <Button size="lg" disabled={busy} onClick={repeat}>
                {t("anotherRound")}
              </Button>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
