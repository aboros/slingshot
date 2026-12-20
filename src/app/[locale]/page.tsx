import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HeroCard } from "@/components/ds";
import { Link } from "@/i18n/navigation";
import { entryCounts } from "@/lib/entry-count";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./login/actions";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tc = await getTranslations("Common");
  const tn = await getTranslations("Nav");
  const th = await getTranslations("Home");
  const tt = await getTranslations("Tournaments");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  // RLS lets a user read only their own profile row.
  const { data: profile } = claims
    ? await supabase
        .from("profiles")
        .select("is_admin, is_organiser")
        .eq("id", claims.sub)
        .maybeSingle()
    : { data: null };
  // The most recent live tournament (RLS: anyone can read non-Draft ones).
  const { data: live } = await supabase
    .from("tournaments")
    .select("id, name, venue")
    .eq("status", "live")
    .order("event_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  const roles = [
    profile?.is_admin ? th("admin") : null,
    profile?.is_organiser ? th("organiser") : null,
  ].filter(Boolean);
  const entered = live
    ? ((await entryCounts(supabase, [live.id])).get(live.id) ?? 0)
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 pt-4">
        <h1 className="text-display leading-[1.1] font-bold tracking-tight">
          {th("headline")}
        </h1>
        <p className="text-body text-muted-foreground">{tc("tagline")}</p>
      </div>
      {live && (
        <HeroCard
          eyebrow={th("liveNow")}
          title={live.name}
          meta={[live.venue, tt("entriesCount", { count: entered })]
            .filter(Boolean)
            .join(" · ")}
        >
          <Link
            href={`/tournaments/${live.id}/leaderboard`}
            className={buttonVariants({
              variant: "outline",
              size: "primary",
              className: "light",
            })}
          >
            {th("openLeaderboard")}
          </Link>
        </HeroCard>
      )}
      <Link
        href="/tournaments"
        className={buttonVariants({ variant: "outline", size: "primary" })}
      >
        {th("allTournaments")}
      </Link>
      <Link
        href="/wsa"
        className={buttonVariants({ variant: "outline", size: "primary" })}
      >
        {tn("wsa")}
      </Link>
      {claims ? (
        <Card tone="filled">
          <div className="flex flex-col gap-2 px-4">
            <p className="text-body">
              {th("signedInAs", { email: String(claims.email ?? "") })}
            </p>
            <p className="text-label text-muted-foreground">
              {th("roles")}: {roles.length ? roles.join(", ") : th("noRoles")}
            </p>
            <form action={signOut}>
              <input type="hidden" name="locale" value={locale} />
              <SubmitButton variant="outline" size="touch">
                {tn("signOut")}
              </SubmitButton>
            </form>
          </div>
        </Card>
      ) : (
        <Link href="/login" className={buttonVariants({ size: "primary" })}>
          {tn("signIn")}
        </Link>
      )}
    </div>
  );
}
