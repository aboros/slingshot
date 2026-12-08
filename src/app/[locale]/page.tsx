import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./login/actions";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tc = await getTranslations("Common");
  const tn = await getTranslations("Nav");
  const th = await getTranslations("Home");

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

  const roles = [
    profile?.is_admin ? th("admin") : null,
    profile?.is_organiser ? th("organiser") : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{tc("appName")}</h1>
      <p className="text-muted-foreground">{tc("tagline")}</p>
      {claims ? (
        <div className="flex flex-col gap-3">
          <p>{th("signedInAs", { email: String(claims.email ?? "") })}</p>
          <p>
            {th("roles")}: {roles.length ? roles.join(", ") : th("noRoles")}
          </p>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" variant="outline">
              {tn("signOut")}
            </Button>
          </form>
        </div>
      ) : (
        <div>
          <Link href="/login" className={buttonVariants()}>
            {tn("signIn")}
          </Link>
        </div>
      )}
    </div>
  );
}
