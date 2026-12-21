import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import {
  Accordion,
  Badge,
  CheckRow,
  ResultFlash,
  PageHeader,
  SearchField,
} from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { setRoles } from "./actions";

const PAGE_SIZE = 50;

export default async function AdminUsersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/users">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("AdminUsers");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Math.max(
    0,
    Number(typeof sp.page === "string" ? sp.page : 0) || 0,
  );
  const result = typeof sp.result === "string" ? sp.result : null;

  const viewer = await getViewer();
  const supabase = await createClient();
  const { data: users } = await supabase.rpc("admin_list_users", {
    p_search: q,
    p_limit: PAGE_SIZE + 1,
    p_offset: page * PAGE_SIZE,
  });
  const rows = (users ?? []).slice(0, PAGE_SIZE);
  const hasNext = (users ?? []).length > PAGE_SIZE;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        className="px-0"
        title={t("title")}
        subtitle={t("subtitle")}
      />
      <form role="search">
        <SearchField
          name="q"
          defaultValue={q}
          placeholder={t("search")}
          aria-label={t("search")}
        />
      </form>
      {result === "saved" && (
        <ResultFlash tone="success" message={t("saved")} />
      )}
      {result === "ownAdmin" && (
        <ResultFlash tone="error" message={t("ownAdmin")} />
      )}
      {result === "error" && <ResultFlash tone="error" message={t("error")} />}

      {rows.length === 0 ? (
        <p className="text-body text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((u) => (
            <li key={u.id}>
              <Accordion
                title={<span className="break-all">{u.email}</span>}
                subtitle={u.display_name ?? t("noProfile")}
                trailing={
                  <span className="flex gap-1.5">
                    {u.is_admin && <Badge tone="warn">{t("admin")}</Badge>}
                    {u.is_organiser && (
                      <Badge tone="open">{t("organiser")}</Badge>
                    )}
                    {!u.is_admin && !u.is_organiser && (
                      <Badge tone="draft">{t("shooter")}</Badge>
                    )}
                  </span>
                }
              >
                <form action={setRoles} className="flex flex-col gap-1 pt-1">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="q" value={q} />
                  <input type="hidden" name="page" value={page} />
                  <CheckRow
                    name="isAdmin"
                    label={t("admin")}
                    defaultChecked={u.is_admin}
                    disabled={u.id === viewer?.id}
                  />
                  {u.id === viewer?.id && (
                    <input type="hidden" name="isAdmin" value="on" />
                  )}
                  <CheckRow
                    name="isOrganiser"
                    label={t("organiser")}
                    defaultChecked={u.is_organiser}
                  />
                  <SubmitButton size="primary" className="mt-2">
                    {t("save")}
                  </SubmitButton>
                </form>
              </Accordion>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-3">
        {page > 0 && (
          <Link
            href={{ pathname: "/admin/users", query: { q, page: page - 1 } }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("previous")}
          </Link>
        )}
        {hasNext && (
          <Link
            href={{ pathname: "/admin/users", query: { q, page: page + 1 } }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("next")}
          </Link>
        )}
      </div>
    </div>
  );
}
