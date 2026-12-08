import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { addEntry, addGuestEntry, removeEntry } from "../../actions";

const OK = new Set(["entryAdded", "guestAdded", "entryRemoved"]);
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export default async function EntriesPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/entries">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status")
    .eq("id", id)
    .single();
  const open = tournament!.status === "draft" || tournament!.status === "open";
  const { data: categories } = await supabase
    .from("categories")
    .select("id, kind, name, position")
    .eq("tournament_id", id)
    .order("position");
  const { data: entries } = await supabase
    .from("entries")
    .select("id, category_id, players(display_name, country, is_child)")
    .eq("tournament_id", id)
    .limit(1000);
  const label = (c: { kind: string | null; name: string | null }) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? "");
  const countries = countryOptions(locale);
  const names = new Map(countries.map((c) => [c.code, c.name]));

  // Player picker: search by name; organisers also see the private note and the
  // last tournaments, to tell guests with the same first name apart.
  type Hit = {
    id: string;
    display_name: string;
    country: string | null;
    is_child: boolean;
    note: string | null;
    history: string[];
  };
  let hits: Hit[] = [];
  if (open && q) {
    const { data: found } = await supabase
      .from("players")
      .select("id, display_name, country, is_child")
      .ilike("display_name", `%${escapeLike(q)}%`)
      .order("display_name")
      .limit(20);
    const ids = (found ?? []).map((p) => p.id);
    const { data: notes } = await supabase
      .from("player_private_notes")
      .select("player_id, note")
      .in("player_id", ids);
    const { data: past } = await supabase
      .from("entries")
      .select("player_id, tournament_id")
      .in("player_id", ids);
    const { data: ts } = await supabase
      .from("tournaments")
      .select("id, name, event_date")
      .in("id", [...new Set((past ?? []).map((e) => e.tournament_id))])
      .order("event_date", { ascending: false });
    hits = (found ?? []).map((p) => ({
      ...p,
      note: notes?.find((n) => n.player_id === p.id)?.note ?? null,
      history: (ts ?? [])
        .filter((x) =>
          (past ?? []).some(
            (e) => e.player_id === p.id && e.tournament_id === x.id,
          ),
        )
        .slice(0, 5)
        .map((x) => x.name),
    }));
  }

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const categorySelect = (name = "categoryId") => (
    <NativeSelect name={name} required aria-label={t("category")}>
      {(categories ?? []).map((c) => (
        <option key={c.id} value={c.id}>
          {label(c)}
        </option>
      ))}
    </NativeSelect>
  );

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <p
          role={OK.has(result) ? "status" : "alert"}
          className={
            OK.has(result)
              ? "text-sm text-green-700 dark:text-green-400"
              : "text-sm text-destructive"
          }
        >
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
        </p>
      )}
      {!open && (
        <p className="rounded-lg border p-3 text-sm">{t("entriesLocked")}</p>
      )}

      {(categories ?? []).map((c) => {
        const list = (entries ?? []).filter((e) => e.category_id === c.id);
        return (
          <section
            key={c.id}
            className="flex flex-col gap-2 rounded-lg border p-4"
          >
            <h2 className="text-lg font-semibold">
              {label(c)} ({list.length})
            </h2>
            {list.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noEntries")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {list.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span>
                      {e.players?.display_name}
                      {e.players?.country && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {names.get(e.players.country) ?? e.players.country}
                        </span>
                      )}
                      {e.players?.is_child && (
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">
                          {t("child")}
                        </span>
                      )}
                    </span>
                    {open && (
                      <form action={removeEntry}>
                        {hidden}
                        <input type="hidden" name="entryId" value={e.id} />
                        <Button type="submit" variant="outline" size="sm">
                          {t("removeEntry")}
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {open && (categories ?? []).length > 0 && (
        <>
          <section className="flex flex-col gap-3 rounded-lg border p-4">
            <h2 className="text-lg font-semibold">{t("addExisting")}</h2>
            <form className="flex gap-2" role="search">
              <Input
                name="q"
                defaultValue={q}
                placeholder={t("searchPlayers")}
                aria-label={t("searchPlayers")}
              />
              <Button type="submit">{t("search")}</Button>
            </form>
            {q && hits.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("noPlayers")}</p>
            )}
            <ul className="flex flex-col gap-2">
              {hits.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">
                      {p.display_name}
                      {p.country && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {names.get(p.country) ?? p.country}
                        </span>
                      )}
                      {p.is_child && (
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">
                          {t("child")}
                        </span>
                      )}
                    </p>
                    {p.note && (
                      <p className="text-sm">
                        {t("privateNote")}: {p.note}
                      </p>
                    )}
                    {p.history.length > 0 && (
                      <p className="text-sm text-muted-foreground">
                        {t("pastTournaments")}: {p.history.join(", ")}
                      </p>
                    )}
                  </div>
                  <form action={addEntry} className="flex flex-wrap gap-2">
                    {hidden}
                    <input type="hidden" name="playerId" value={p.id} />
                    {categorySelect()}
                    <Button type="submit">{t("addEntry")}</Button>
                  </form>
                </li>
              ))}
            </ul>
          </section>

          <form
            action={addGuestEntry}
            className="flex flex-col gap-3 rounded-lg border p-4"
          >
            {hidden}
            <h2 className="text-lg font-semibold">{t("addGuest")}</h2>
            <p className="text-sm text-muted-foreground">{t("publicNotice")}</p>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gname">{t("displayName")}</Label>
              <Input id="gname" name="displayName" required maxLength={100} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gcountry">{t("country")}</Label>
              <NativeSelect id="gcountry" name="country" defaultValue="">
                <option value="">{t("countryNone")}</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gnote">{t("note")}</Label>
              <Textarea id="gnote" name="note" maxLength={1000} />
              <p className="text-sm text-muted-foreground">{t("noteHint")}</p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="gcat">{t("category")}</Label>
              <NativeSelect id="gcat" name="categoryId" required>
                {(categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c)}
                  </option>
                ))}
              </NativeSelect>
              <p className="text-sm text-muted-foreground">{t("kidsHint")}</p>
            </div>
            <div>
              <Button type="submit">{t("addGuestButton")}</Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
