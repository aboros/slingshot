import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  CheckRow,
  DirtyForm,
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
        <DirtyForm
          action={setRoles}
          unitsMessage={t("usersChanged")}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="q" value={q} />
          <input type="hidden" name="page" value={page} />
          <ul className="flex flex-col gap-3">
            {rows.map((u) => (
              <li
                key={u.id}
                data-unit
                className="group rounded-2xl border-[1.5px] border-border px-4 py-3"
              >
                <input
                  type="hidden"
                  name="orig"
                  value={`${u.id}|${u.is_admin ? 1 : 0}|${u.is_organiser ? 1 : 0}`}
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-body font-semibold">
                      {u.email}
                    </p>
                    <p className="text-label text-muted-foreground">
                      {u.display_name ?? t("noProfile")}
                    </p>
                  </div>
                  <span className="hidden shrink-0 text-label font-semibold text-info-text group-data-changed:inline">
                    {t("changed")}
                  </span>
                </div>
                <CheckRow
                  name={`admin:${u.id}`}
                  label={t("admin")}
                  defaultChecked={u.is_admin}
                  disabled={u.id === viewer?.id}
                />
                {u.id === viewer?.id && (
                  <input type="hidden" name={`admin:${u.id}`} value="on" />
                )}
                <CheckRow
                  name={`org:${u.id}`}
                  label={t("organiser")}
                  defaultChecked={u.is_organiser}
                />
              </li>
            ))}
          </ul>
        </DirtyForm>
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
