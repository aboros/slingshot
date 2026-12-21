import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import {
  Accordion,
  Badge,
  Field,
  LinkCard,
  ResultFlash,
  PageHeader,
  SearchField,
  fieldControlClass,
} from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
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

  const { count } = await supabase
    .from("players")
    .select("id", { count: "exact", head: true });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="px-0"
        title={t("title")}
        subtitle={t("subtitle", { n: count ?? 0 })}
      />
      {result === "invalid" && (
        <ResultFlash tone="error" message={t("invalid")} />
      )}
      {result === "error" && (
        <ResultFlash tone="error" message={t("errors.error")} />
      )}

      <form role="search">
        <SearchField
          name="q"
          defaultValue={q}
          placeholder={t("search")}
          aria-label={t("search")}
        />
      </form>

      {rows.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((p) => (
            <li key={p.id}>
              <LinkCard href={`/admin/players/${p.id}`}>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-body font-semibold">
                    {p.display_name}
                  </span>
                  {p.is_child && <Badge tone="draft">{t("child")}</Badge>}
                  {p.user_id && <Badge tone="open">{t("linked")}</Badge>}
                  {p.legacy_id && (
                    <Badge tone="warn">
                      {t("legacy")} {p.legacy_id}
                    </Badge>
                  )}
                </span>
                {p.country && (
                  <span className="text-label text-muted-foreground">
                    {names.get(p.country) ?? p.country}
                  </span>
                )}
              </LinkCard>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-3">
        {page > 0 && (
          <Link
            href={{ pathname: "/admin/players", query: { q, page: page - 1 } }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("previous")}
          </Link>
        )}
        {hasNext && (
          <Link
            href={{ pathname: "/admin/players", query: { q, page: page + 1 } }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("next")}
          </Link>
        )}
      </div>

      <Accordion title={t("create")} subtitle={t("publicNotice")}>
        <form action={createPlayer} className="flex flex-col gap-4 pt-1">
          <input type="hidden" name="locale" value={locale} />
          <Field label={t("displayName")} htmlFor="displayName">
            <input
              id="displayName"
              name="displayName"
              required
              maxLength={100}
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("country")} htmlFor="country">
            <select
              id="country"
              name="country"
              defaultValue=""
              className={fieldControlClass}
            >
              <option value="">{t("countryNone")}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("note")} htmlFor="note" hint={t("noteHint")}>
            <Textarea id="note" name="note" maxLength={1000} />
          </Field>
          <SubmitButton size="primary">{t("add")}</SubmitButton>
        </form>
      </Accordion>
    </div>
  );
}
