import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { Link } from "@/i18n/navigation";
import { loadResults } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";

const MAX_TOURNAMENTS = 20;

async function loadPlayer(id: string) {
  const supabase = await createClient();
  // RLS: a player is visible through an entry in a non-Draft tournament.
  const { data: player } = await supabase
    .from("players")
    .select("id, display_name, country, is_child")
    .eq("id", id)
    .maybeSingle();
  // Children have no public shooter page (PRD 7, 8.9).
  if (!player || player.is_child) return null;
  return { supabase, player };
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/players/[id]">): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadPlayer(id);
  return { title: loaded?.player.display_name ?? undefined };
}

export default async function PlayerPage({
  params,
}: PageProps<"/[locale]/players/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Shooter");
  const tc = await getTranslations("Categories");
  const loaded = await loadPlayer(id);
  if (!loaded) notFound();
  const { supabase, player } = loaded;

  const { data: profile } = await supabase
    .from("public_profiles")
    .select("photo_path, bio, links")
    .eq("player_id", id)
    .maybeSingle();
  const photoUrl = profile?.photo_path
    ? supabase.storage.from("avatars").getPublicUrl(profile.photo_path).data
        .publicUrl
    : null;

  const { data: mine } = await supabase
    .from("entries")
    .select("tournament_id, category_id")
    .eq("player_id", id)
    .limit(200);
  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id, name, event_date, status")
    .in("id", [...new Set((mine ?? []).map((e) => e.tournament_id))])
    .neq("status", "draft");
  const byTournament = new Map<
    string,
    { name: string; date: string; status: string; categoryIds: string[] }
  >();
  for (const tn of tournaments ?? [])
    byTournament.set(tn.id, {
      name: tn.name,
      date: tn.event_date,
      status: tn.status,
      categoryIds: (mine ?? [])
        .filter((e) => e.tournament_id === tn.id)
        .map((e) => e.category_id),
    });
  const recent = [...byTournament.entries()]
    .sort((a, b) => b[1].date.localeCompare(a[1].date))
    .slice(0, MAX_TOURNAMENTS);

  const history = [];
  for (const [tid, tn] of recent) {
    const { categories } = await loadResults(supabase, tid, (c) =>
      c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
    );
    for (const c of categories) {
      if (!tn.categoryIds.includes(c.id)) continue;
      const row = c.rows.find((r) => r.playerId === id);
      if (row)
        history.push({
          tournamentId: tid,
          tournament: tn.name,
          date: tn.date,
          status: tn.status,
          category: c.label,
          rank: row.rank,
          points: row.points,
          of: c.rows.length,
        });
    }
  }
  const countries = new Intl.DisplayNames([locale], { type: "region" });
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt=""
            className="size-20 rounded-full object-cover"
          />
        )}
        <div>
          <h1 className="text-2xl font-semibold">{player.display_name}</h1>
          {player.country && (
            <p className="text-muted-foreground">
              {countries.of(player.country) ?? player.country}
            </p>
          )}
        </div>
      </div>
      {profile?.bio && <p className="whitespace-pre-line">{profile.bio}</p>}
      {profile && (profile.links ?? []).length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {(profile.links ?? []).map((l) => (
            <li key={l}>
              <a
                href={l}
                rel="noopener noreferrer nofollow"
                className="underline"
              >
                {l}
              </a>
            </li>
          ))}
        </ul>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("history")}</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((h) => (
              <li
                key={`${h.tournamentId}-${h.category}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <span>
                  <Link
                    href={`/tournaments/${h.tournamentId}`}
                    className="font-medium underline"
                  >
                    {h.tournament}
                  </Link>
                  <span className="block text-muted-foreground">
                    {fmt.format(new Date(h.date))} · {h.category}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {h.rank !== null && (
                    <span className="font-semibold">
                      {t("rankOf", { rank: h.rank, of: h.of })}
                    </span>
                  )}
                  <span>{t("pointsN", { n: h.points })}</span>
                  {h.status !== "finished" && <StatusBadge status={h.status} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
