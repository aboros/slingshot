import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AppBar, ChevronLeftIcon } from "@/components/ds";
import { Link, redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import {
  accessLevel,
  loadAllForfeits,
  loadAllShots,
  loadBoardConfig,
} from "@/lib/scoring-data";
import { createClient } from "@/lib/supabase/server";
import { targetLabel } from "@/lib/targets";
import {
  computeCategoryStats,
  isShootoffRoundComplete,
  isShootoffStale,
  rankEntries,
  remainingTies,
  shootoffCandidates,
  shootoffShotsPoints,
  type Shootoff,
} from "@/rules";
import { ScoreNav } from "../../score-nav";
import { ShootoffPanel, type GroupView } from "./shootoff-panel";

export default async function ShootoffPage({
  params,
}: PageProps<"/[locale]/score/[id]/shootoff">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);
  const t = await getTranslations("Score");
  const tc = await getTranslations("Categories");
  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, name, status, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!tournament) notFound();
  const level = await accessLevel(supabase, viewer, tournament);
  if (level === "none") redirect({ href: "/score", locale });

  const config = await loadBoardConfig(supabase, id, viewer.id, (c) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
  );
  const [shots, forfeits] = await Promise.all([
    loadAllShots(supabase, id),
    loadAllForfeits(supabase, id),
  ]);
  const { data: soRows } = await supabase
    .from("shootoffs")
    .select("id, category_id, base_totals, created_at")
    .eq("tournament_id", id)
    .order("created_at");
  const { data: soEntries } = await supabase
    .from("shootoff_entries")
    .select("shootoff_id, entry_id")
    .eq("tournament_id", id);
  const { data: soShots } = await supabase
    .from("shootoff_shots")
    .select("id, shootoff_id, round_number, entry_id, position, hit")
    .eq("tournament_id", id)
    .is("voided_at", null)
    .limit(1000);
  const { data: soRounds } = await supabase
    .from("shootoff_rounds")
    .select("shootoff_id, round_number")
    .eq("tournament_id", id);

  const groups: GroupView[] = [];
  let staleCount = 0;

  for (const cat of config.categories) {
    if (cat.rounds.length === 0) continue;
    const catEntries = config.entries.filter((e) => e.categoryId === cat.id);
    const shootoffs: (Shootoff & { dbId: string })[] = (soRows ?? [])
      .filter((s) => s.category_id === cat.id)
      .map((s) => ({
        dbId: s.id,
        id: s.id,
        entryIds: (soEntries ?? [])
          .filter((e) => e.shootoff_id === s.id)
          .map((e) => e.entry_id),
        baseTotals: s.base_totals as Record<string, number>,
        shots: (soShots ?? [])
          .filter((x) => x.shootoff_id === s.id)
          .map((x) => ({
            entryId: x.entry_id,
            round: x.round_number,
            position: x.position,
            hit: x.hit,
          })),
      }));
    const inputs = catEntries.map((e) => ({
      entryId: e.id,
      shots: shots
        .filter((s) => s.entry_id === e.id)
        .map((s) => ({
          entryId: e.id,
          round: s.round_number,
          position: s.position,
          hit: s.hit,
        })),
      forfeits: forfeits
        .filter((f) => f.entry_id === e.id)
        .map((f) => ({ entryId: e.id, round: f.round_number })),
    }));
    const base = computeCategoryStats(inputs, cat.rounds, cat.points);
    const baseTotals = Object.fromEntries(
      base.map((s) => [s.entryId, s.basePoints]),
    );
    const valid = shootoffs.filter((s) => !isShootoffStale(s, baseTotals));
    staleCount += shootoffs.length - valid.length;
    const stats = computeCategoryStats(inputs, cat.rounds, cat.points, valid);
    const ranked = rankEntries(stats);
    const first = cat.rounds[0];
    const lineLength = first.targetLine.length;
    const nameOf = (eid: string) =>
      catEntries.find((e) => e.id === eid)?.name ?? "";

    for (const ids of shootoffCandidates(ranked, cat.rounds.length)) {
      const same = (s: Shootoff) =>
        s.entryIds.length === ids.length &&
        ids.every((i) => s.entryIds.includes(i));
      const active = [...valid].reverse().find(same);
      let view: GroupView["shootoff"] = null;
      if (active) {
        const rounds = (soRounds ?? [])
          .filter((r) => r.shootoff_id === active.dbId)
          .map((r) => r.round_number);
        const current = Math.max(1, ...rounds);
        const complete = isShootoffRoundComplete(active, current, lineLength);
        const pts = Object.fromEntries(
          active.entryIds.map((e) => [
            e,
            shootoffShotsPoints(
              active.shots.filter((s) => s.entryId === e),
              first,
              cat.points,
            ),
          ]),
        );
        view = {
          id: active.dbId,
          round: current,
          complete,
          canRepeat:
            complete && remainingTies(active, pts).length === ids.length,
          lineLabels: first.targetLine.map(targetLabel),
          members: active.entryIds.map((e) => ({
            entryId: e,
            name: nameOf(e),
            shots: (soShots ?? [])
              .filter(
                (x) =>
                  x.shootoff_id === active.dbId &&
                  x.entry_id === e &&
                  x.round_number === current,
              )
              .map((x) => ({ id: x.id, position: x.position, hit: x.hit })),
          })),
        };
      }
      groups.push({
        key: `${cat.id}-${ids.join("-")}`,
        categoryId: cat.id,
        category: cat.label,
        tournamentId: id,
        entries: ids.map((e) => ({
          id: e,
          name: nameOf(e),
          points: ranked.find((r) => r.entryId === e)?.points ?? 0,
          basePoints: baseTotals[e] ?? 0,
        })),
        shootoff: view,
      });
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col gap-4">
      <AppBar
        className="-mx-4 -mt-4"
        title={t("shootoffTitle")}
        subtitle={tournament.name}
        back={
          <Link
            href={`/score/${id}`}
            aria-label={t("backToScoring")}
            className="-ml-2 flex size-touch items-center justify-center"
          >
            <ChevronLeftIcon strokeWidth={2.2} />
          </Link>
        }
      />
      <p className="text-label text-muted-foreground">{t("shootoffHint")}</p>
      {staleCount > 0 && (
        <p
          role="status"
          className="rounded-lg bg-warn-soft p-3 text-label font-semibold text-warn-text"
        >
          {t("shootoffStale", { n: staleCount })}
        </p>
      )}
      {tournament.status !== "live" && (
        <p role="alert" className="text-body font-semibold text-miss">
          {t("notLive")}
        </p>
      )}
      {groups.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("noTies")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <ShootoffPanel key={g.key} group={g} />
          ))}
        </div>
      )}
      <ScoreNav
        tournamentId={id}
        active="shootoff"
        manager={level === "manager"}
      />
    </div>
  );
}
