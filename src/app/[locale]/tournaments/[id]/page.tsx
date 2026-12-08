import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth";
import { loadResults, podium } from "@/lib/results-data";
import { createClient } from "@/lib/supabase/server";
import { signUp, withdraw } from "../actions";

export default async function TournamentPage({
  params,
  searchParams,
}: PageProps<"/[locale]/tournaments/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Tournaments");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!tournament) notFound();

  const { data: categories } = await supabase
    .from("categories")
    .select("id, kind, name, position")
    .eq("tournament_id", id)
    .order("position");
  const { data: rounds } = await supabase
    .from("rounds")
    .select("category_id, round_number, multiplier, target_line")
    .in(
      "category_id",
      (categories ?? []).map((c) => c.id),
    );
  const { data: entries } = await supabase
    .from("entries")
    .select(
      "id, category_id, player_id, players(display_name, country, user_id, is_child)",
    )
    .eq("tournament_id", id)
    .limit(1000);

  const results =
    tournament.status === "finished"
      ? (
          await loadResults(supabase, id, (c) =>
            c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? ""),
          )
        ).categories
      : [];

  const viewer = await getViewer();
  const { data: me } = viewer
    ? await supabase
        .from("players")
        .select("id")
        .eq("user_id", viewer.id)
        .maybeSingle()
    : { data: null };
  const canManage =
    viewer &&
    (viewer.isAdmin ||
      (viewer.isOrganiser && viewer.id === tournament.owner_id));
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
    new Date(tournament.event_date),
  );
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const label = (c: { kind: string | null; name: string | null }) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? "");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{tournament.name}</h1>
        <StatusBadge status={tournament.status} />
      </div>
      <p className="text-muted-foreground">
        {date}
        {tournament.venue ? ` · ${tournament.venue}` : ""}
      </p>
      {tournament.status !== "draft" && (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/tournaments/${id}/leaderboard`}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("leaderboard")}
          </Link>
          {tournament.status !== "open" && (
            <>
              <Link
                href={`/tournaments/${id}/print/results`}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("printResults")}
              </Link>
              <Link
                href={`/tournaments/${id}/print/diplomas`}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("printDiplomas")}
              </Link>
              <Link
                href={`/tournaments/${id}/print/shots`}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("printShots")}
              </Link>
            </>
          )}
        </div>
      )}
      {tournament.status === "finished" && (
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">{t("finalResults")}</h2>
          {results.map((c) => {
            const top = podium(c.rows);
            return top.length === 0 ? null : (
              <div key={c.id}>
                <h3 className="font-medium">{c.label}</h3>
                <ol className="text-sm">
                  {top.map((r) => (
                    <li key={r.entryId}>
                      {r.rank}.{" "}
                      {r.isChild ? (
                        r.name
                      ) : (
                        <Link
                          href={`/players/${r.playerId}`}
                          className="underline"
                        >
                          {r.name}
                        </Link>
                      )}{" "}
                      · {r.points}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </section>
      )}
      {canManage && (
        <div>
          <Link
            href={`/organiser/${id}`}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("manage")}
          </Link>
        </div>
      )}
      {result && (
        <p
          role={["signedUp", "withdrawn"].includes(result) ? "status" : "alert"}
          className={
            ["signedUp", "withdrawn"].includes(result)
              ? "text-sm text-green-700 dark:text-green-400"
              : "text-sm text-destructive"
          }
        >
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
          {result === "profileNeeded" && (
            <>
              {" "}
              <Link href="/profile" className="underline">
                {t("goToProfile")}
              </Link>
            </>
          )}
        </p>
      )}
      {tournament.status === "open" && !viewer && (
        <p className="text-sm">
          <Link href="/login" className="underline">
            {t("signInToSignUp")}
          </Link>
        </p>
      )}

      {(categories ?? []).map((c) => {
        const cr = (rounds ?? []).filter((r) => r.category_id === c.id);
        const list = (entries ?? []).filter((e) => e.category_id === c.id);
        const mine = list.find((e) => me && e.player_id === me.id);
        return (
          <section
            key={c.id}
            className="flex flex-col gap-2 rounded-lg border p-4"
          >
            <h2 className="text-lg font-semibold">{label(c)}</h2>
            <p className="text-sm text-muted-foreground">
              {t("roundsSummary", { rounds: cr.length })}
            </p>
            {tournament.status === "open" && viewer && c.kind !== "kids" && (
              <form action={mine ? withdraw : signUp}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="tournamentId" value={id} />
                <input type="hidden" name="categoryId" value={c.id} />
                {mine && <input type="hidden" name="entryId" value={mine.id} />}
                <Button type="submit" variant={mine ? "outline" : "default"}>
                  {mine ? t("withdraw") : t("signUp")}
                </Button>
              </form>
            )}
            {list.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noEntries")}</p>
            ) : (
              <ul className="grid gap-1 sm:grid-cols-2">
                {list.map((e) => (
                  <li key={e.id} className="text-sm">
                    {e.players?.is_child ? (
                      e.players?.display_name
                    ) : (
                      <Link
                        href={`/players/${e.player_id}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {e.players?.display_name}
                      </Link>
                    )}
                    {e.players?.country ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {names.of(e.players.country) ?? e.players.country}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tournaments/[id]">): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  return { title: data?.name };
}
