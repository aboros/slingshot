import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { createPlayer } from "./actions";

const PAGE_SIZE = 50;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export default async function AdminPlayersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/players">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("AdminPlayers");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(
    0,
    Number(typeof sp.page === "string" ? sp.page : 0) || 0,
  );
  const result = typeof sp.result === "string" ? sp.result : null;

  const supabase = await createClient();
  let query = supabase
    .from("players")
    .select("id, display_name, country, is_child, user_id, legacy_id")
    .order("display_name")
    .order("id")
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  if (q) query = query.ilike("display_name", `%${escapeLike(q)}%`);
  const { data } = await query;
  const rows = (data ?? []).slice(0, PAGE_SIZE);
  const hasNext = (data ?? []).length > PAGE_SIZE;
  const countries = countryOptions(locale);
  const names = new Map(countries.map((c) => [c.code, c.name]));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {result === "invalid" && (
        <p role="alert" className="text-sm text-destructive">
          {t("invalid")}
        </p>
      )}
      {result === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {t("errors.error")}
        </p>
      )}

      <form
        action={createPlayer}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">{t("create")}</h2>
        <input type="hidden" name="locale" value={locale} />
        <p className="text-sm text-muted-foreground">{t("publicNotice")}</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="displayName">{t("displayName")}</Label>
          <Input id="displayName" name="displayName" required maxLength={100} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="country">{t("country")}</Label>
          <NativeSelect id="country" name="country" defaultValue="">
            <option value="">{t("countryNone")}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="note">{t("note")}</Label>
          <Textarea id="note" name="note" maxLength={1000} />
          <p className="text-sm text-muted-foreground">{t("noteHint")}</p>
        </div>
        <div>
          <Button type="submit">{t("add")}</Button>
        </div>
      </form>

      <form className="flex gap-2" role="search">
        <Input
          name="q"
          defaultValue={q}
          placeholder={t("search")}
          aria-label={t("search")}
        />
        <Button type="submit">{t("searchButton")}</Button>
      </form>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/players/${p.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted"
              >
                <span className="font-medium">{p.display_name}</span>
                <span className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {p.country && (
                    <span>{names.get(p.country) ?? p.country}</span>
                  )}
                  {p.is_child && (
                    <span className="rounded bg-muted px-1.5 py-0.5">
                      {t("child")}
                    </span>
                  )}
                  {p.user_id && (
                    <span className="rounded bg-muted px-1.5 py-0.5">
                      {t("linked")}
                    </span>
                  )}
                  {p.legacy_id && (
                    <span className="rounded bg-muted px-1.5 py-0.5">
                      {t("legacy")} {p.legacy_id}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        {page > 0 && (
          <Link
            href={{ pathname: "/admin/players", query: { q, page: page - 1 } }}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("previous")}
          </Link>
        )}
        {hasNext && (
          <Link
            href={{ pathname: "/admin/players", query: { q, page: page + 1 } }}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("next")}
          </Link>
        )}
      </div>
    </div>
  );
}
