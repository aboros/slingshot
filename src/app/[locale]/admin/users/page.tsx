import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <form className="flex gap-2" role="search">
        <Input
          name="q"
          defaultValue={q}
          placeholder={t("search")}
          aria-label={t("search")}
        />
        <Button type="submit">{t("searchButton")}</Button>
      </form>
      {result === "saved" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {t("saved")}
        </p>
      )}
      {result === "ownAdmin" && (
        <p role="alert" className="text-sm text-destructive">
          {t("ownAdmin")}
        </p>
      )}
      {result === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {t("error")}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((u) => (
            <li key={u.id} className="rounded-lg border p-3">
              <form
                action={setRoles}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="userId" value={u.id} />
                <input type="hidden" name="q" value={q} />
                <input type="hidden" name="page" value={page} />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {u.display_name ?? t("noProfile")}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {u.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="isAdmin"
                      defaultChecked={u.is_admin}
                      disabled={u.id === viewer?.id}
                      className="size-4"
                    />
                    {t("admin")}
                    {u.id === viewer?.id && (
                      <input type="hidden" name="isAdmin" value="on" />
                    )}
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="isOrganiser"
                      defaultChecked={u.is_organiser}
                      className="size-4"
                    />
                    {t("organiser")}
                  </label>
                  <Button type="submit" variant="outline">
                    {t("save")}
                  </Button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        {page > 0 && (
          <Link
            href={{ pathname: "/admin/users", query: { q, page: page - 1 } }}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("previous")}
          </Link>
        )}
        {hasNext && (
          <Link
            href={{ pathname: "/admin/users", query: { q, page: page + 1 } }}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("next")}
          </Link>
        )}
      </div>
    </div>
  );
}
