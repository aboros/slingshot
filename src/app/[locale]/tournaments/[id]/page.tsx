import type { Metadata } from "next";
import { SubmitButton } from "@/components/ds/submit-button";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Accordion, BackLink, ListRow, TitleBlock } from "@/components/ds";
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
        .select("id, display_name")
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

  const entered = (entries ?? []).length;
  const meta = [date, tournament.venue, t("entriesCount", { count: entered })]
    .filter(Boolean)
    .join(" · ");
  const isOk = result && ["signedUp", "withdrawn"].includes(result);
  const standings = results.filter((c) => podium(c.rows).length > 0);
  const signable = (categories ?? []).filter((c) => c.kind !== "kids");

  return (
    <div className="flex flex-col gap-5">
      <div className="-mx-4 flex flex-col">
        <BackLink href="/tournaments" className="px-4">
          {t("title")}
        </BackLink>
        <TitleBlock
          badge={<StatusBadge status={tournament.status} />}
          title={tournament.name}
          meta={meta}
        />
      </div>

      {result && (
        <p
          role={isOk ? "status" : "alert"}
          className={
            isOk
              ? "rounded-xl bg-hit-soft p-3.5 text-body text-hit-text"
              : "rounded-xl bg-miss-soft p-3.5 text-body text-miss"
          }
        >
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
          {result === "profileNeeded" && (
            <>
              {" "}
              <Link href="/profile" className="font-semibold underline">
                {t("goToProfile")}
              </Link>
            </>
          )}
        </p>
      )}

      {tournament.status === "open" && !viewer && (
        <Link href="/login" className={buttonVariants({ size: "primary" })}>
          {t("signInToSignUp")}
        </Link>
      )}
      {tournament.status === "open" && viewer && signable.length > 0 && (
        <Card tone="filled" className="gap-3 px-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-body font-bold">
              {me ? t("signUpAs", { name: me.display_name }) : t("signUp")}
            </h2>
            <p className="text-body text-muted-foreground">{t("signUpHint")}</p>
          </div>
          <div className="flex gap-3">
            {signable.map((c) => {
              const mine = (entries ?? []).find(
                (e) => e.category_id === c.id && me && e.player_id === me.id,
              );
              return (
                <form
                  key={c.id}
                  action={mine ? withdraw : signUp}
                  className="flex flex-1"
                >
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="tournamentId" value={id} />
                  <input type="hidden" name="categoryId" value={c.id} />
                  {mine && (
                    <input type="hidden" name="entryId" value={mine.id} />
                  )}
                  <SubmitButton
                    size="primary"
                    variant={mine ? "outline" : "default"}
                    className="flex-1"
                  >
                    {mine
                      ? t("withdrawFrom", { category: label(c) })
                      : t("signUpFor", { category: label(c) })}
                  </SubmitButton>
                </form>
              );
            })}
          </div>
        </Card>
      )}

      {tournament.status === "live" && (
        <Link
          href={`/tournaments/${id}/leaderboard`}
          className={buttonVariants({ size: "primary" })}
        >
          {t("openLiveLeaderboard")}
        </Link>
      )}
      {tournament.status === "finished" && (
        <>
          <Link
            href={`/tournaments/${id}/leaderboard`}
            className={buttonVariants({ size: "primary" })}
          >
            {t("finalResults")}
          </Link>
          <div className="flex gap-3">
            <Link
              href={`/tournaments/${id}/print/shots`}
              className={buttonVariants({
                variant: "outline",
                size: "touch",
                className: "flex-1",
              })}
            >
              {t("printShots")}
            </Link>
            <Link
              href={`/tournaments/${id}/print/diplomas`}
              className={buttonVariants({
                variant: "outline",
                size: "touch",
                className: "flex-1",
              })}
            >
              {t("printDiplomas")}
            </Link>
          </div>
          <Link
            href={`/tournaments/${id}/print/results`}
            className={buttonVariants({
              variant: "outline",
              size: "touch",
              className: "w-full",
            })}
          >
            {t("printResults")}
          </Link>
        </>
      )}
      {tournament.status === "live" && (
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/tournaments/${id}/print/results`}
            className={buttonVariants({
              variant: "outline",
              size: "touch",
              className: "w-full",
            })}
          >
            {t("printResults")}
          </Link>
        </div>
      )}
      {tournament.status === "open" && (
        <Link
          href={`/tournaments/${id}/leaderboard`}
          className={buttonVariants({
            variant: "outline",
            size: "touch",
            className: "w-full",
          })}
        >
          {t("leaderboard")}
        </Link>
      )}
      {canManage && (
        <Link
          href={`/organiser/${id}`}
          className={buttonVariants({
            variant: "outline",
            size: "touch",
            className: "w-full",
          })}
        >
          {t("manage")}
        </Link>
      )}

      {(tournament.status === "live" || tournament.status === "finished") &&
        standings.map((c) => (
          <section key={c.id} className="flex flex-col gap-1">
            <h2 className="text-body font-bold">
              {t(tournament.status === "live" ? "topNow" : "podium", {
                category: c.label,
              })}
            </h2>
            <ol className="-mx-4 flex flex-col">
              {podium(c.rows).map((r) => (
                <li key={r.entryId}>
                  <ListRow
                    rank={r.rank}
                    rankTone={r.rank === 1 ? "accent" : "default"}
                    name={
                      r.isChild ? (
                        r.name
                      ) : (
                        <Link href={`/players/${r.playerId}`}>{r.name}</Link>
                      )
                    }
                    meta={r.country ? (names.of(r.country) ?? r.country) : null}
                    points={r.points}
                  />
                </li>
              ))}
            </ol>
          </section>
        ))}

      <section className="flex flex-col gap-3">
        <h2 className="text-body font-bold">{t("entries")}</h2>
        {(categories ?? []).map((c) => {
          const cr = (rounds ?? []).filter((r) => r.category_id === c.id);
          const list = (entries ?? []).filter((e) => e.category_id === c.id);
          return (
            <Accordion
              key={c.id}
              title={label(c)}
              subtitle={`${t("roundsSummary", { rounds: cr.length })} · ${t("entriesCount", { count: list.length })}`}
            >
              {list.length === 0 ? (
                <p className="text-body text-muted-foreground">
                  {t("noEntries")}
                </p>
              ) : (
                <ul className="flex flex-col">
                  {list.map((e) => (
                    <li
                      key={e.id}
                      className="flex min-h-touch items-center justify-between gap-2 text-body"
                    >
                      {e.players?.is_child ? (
                        e.players?.display_name
                      ) : (
                        <Link
                          href={`/players/${e.player_id}`}
                          className="font-medium"
                        >
                          {e.players?.display_name}
                        </Link>
                      )}
                      {e.players?.country ? (
                        <span className="text-label text-muted-foreground">
                          {names.of(e.players.country) ?? e.players.country}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Accordion>
          );
        })}
      </section>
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
