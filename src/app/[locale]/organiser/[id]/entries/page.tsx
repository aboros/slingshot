import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Accordion,
  Badge,
  EntryRow,
  Field,
  FullScreenSheet,
  Notice,
  ResultFlash,
  fieldControlClass,
} from "@/components/ds";
import { SubmitButton } from "@/components/ds/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { addGuestEntry, removeEntry } from "../../actions";
import { PlayerPicker, type PickerPlayer } from "./player-picker";

const OK = new Set(["entryAdded", "guestAdded", "entryRemoved"]);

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
  const catParam = typeof sp.cat === "string" ? sp.cat : null;
  const addParam = sp.add === "user" || sp.add === "guest" ? sp.add : null;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status, name")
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
    .select(
      "id, category_id, player_id, players(display_name, country, is_child)",
    )
    .eq("tournament_id", id)
    .limit(1000);
  const label = (c: { kind: string | null; name: string | null }) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? "");
  const countries = countryOptions(locale);
  const names = new Map(countries.map((c) => [c.code, c.name]));

  // Player picker: the names are loaded once and filtered while typing.
  // Notes and past tournaments are fetched for the few visible results only.
  const cats = categories ?? [];
  const sheetCat =
    open && addParam ? cats.find((c) => c.id === catParam) : undefined;
  const pickerPlayers: PickerPlayer[] = [];
  if (sheetCat && addParam === "user") {
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data } = await supabase
        .from("players")
        .select("id, display_name, country, is_child")
        .order("display_name")
        .order("id")
        .range(from, from + PAGE - 1);
      for (const p of data ?? [])
        pickerPlayers.push({
          id: p.id,
          name: p.display_name,
          country: p.country ? (names.get(p.country) ?? p.country) : null,
          isChild: p.is_child,
        });
      if ((data ?? []).length < PAGE) break;
    }
  }
  const entered: Record<string, string[]> = {};
  for (const e of entries ?? []) {
    if (!e.player_id) continue;
    (entered[e.player_id] ??= []).push(e.category_id);
  }

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );

  const base = `/organiser/${id}/entries` as const;

  // --- Add user / Add guest: a full-screen sheet for one category.
  if (sheetCat && addParam) {
    const message =
      result &&
      (t.has(`results.${result}`)
        ? t(`results.${result}`)
        : t("results.error"));
    return (
      <FullScreenSheet
        title={addParam === "user" ? t("addUser") : t("addGuest")}
        subtitle={`${label(sheetCat)} · ${tournament!.name}`}
        closeHref={{ pathname: base, query: { cat: sheetCat.id } }}
        closeLabel={t("sheetClose")}
        backLabel={t("sheetBack")}
      >
        {message && (
          <Notice tone={OK.has(result) ? "ok" : "error"}>{message}</Notice>
        )}
        {addParam === "user" ? (
          <PlayerPicker
            tournamentId={id}
            categoryId={sheetCat.id}
            players={pickerPlayers}
            entered={(entries ?? [])
              .filter((e) => e.category_id === sheetCat.id && e.player_id)
              .map((e) => e.player_id!)}
          />
        ) : (
          <form action={addGuestEntry} className="flex flex-col gap-4">
            {hidden}
            <input type="hidden" name="categoryId" value={sheetCat.id} />
            <input type="hidden" name="cat" value={sheetCat.id} />
            <input type="hidden" name="add" value="guest" />
            <Field
              label={t("displayName")}
              htmlFor="gname"
              hint={t("publicNotice")}
            >
              <input
                id="gname"
                name="displayName"
                required
                maxLength={100}
                autoFocus
                className={fieldControlClass}
              />
            </Field>
            <Field label={t("country")} htmlFor="gcountry">
              <select
                id="gcountry"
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
            <Field label={t("note")} htmlFor="gnote" hint={t("noteHint")}>
              <Textarea id="gnote" name="note" maxLength={1000} />
            </Field>
            {sheetCat.kind === "kids" && (
              <Notice tone="info">{t("kidsHint")}</Notice>
            )}
            <SubmitButton size="primary">{t("addGuestButton")}</SubmitButton>
          </form>
        )}
      </FullScreenSheet>
    );
  }

  const openCat = cats.some((c) => c.id === catParam)
    ? catParam
    : (cats[0]?.id ?? null);

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <ResultFlash
          tone={OK.has(result) ? "success" : "error"}
          message={
            t.has(`results.${result}`)
              ? t(`results.${result}`)
              : t("results.error")
          }
        />
      )}
      {!open && <Notice tone="warn">{t("entriesLocked")}</Notice>}

      <section className="flex flex-col gap-3">
        {cats.map((c) => {
          const list = (entries ?? []).filter((e) => e.category_id === c.id);
          return (
            <Accordion
              key={c.id}
              defaultOpen={c.id === openCat}
              title={t("enteredIn", { category: label(c), n: list.length })}
              subtitle={list
                .slice(0, 3)
                .map((e) => e.players?.display_name)
                .join(", ")}
            >
              {list.length === 0 ? (
                <p className="text-body text-muted-foreground">
                  {t("noEntries")}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {list.map((e) => (
                    <EntryRow
                      key={e.id}
                      name={e.players?.display_name}
                      country={
                        e.players?.country
                          ? (names.get(e.players.country) ?? e.players.country)
                          : null
                      }
                      badge={
                        e.players?.is_child && (
                          <Badge tone="warn">{t("child")}</Badge>
                        )
                      }
                      action={
                        open && (
                          <form action={removeEntry}>
                            {hidden}
                            <input type="hidden" name="entryId" value={e.id} />
                            <input type="hidden" name="cat" value={c.id} />
                            <SubmitButton variant="danger-outline" size="touch">
                              {t("removeEntry")}
                            </SubmitButton>
                          </form>
                        )
                      }
                    />
                  ))}
                </ul>
              )}
              {open && (
                <div className="flex gap-3 pt-2">
                  <Link
                    href={{ pathname: base, query: { add: "user", cat: c.id } }}
                    className={buttonVariants({
                      size: "touch",
                      className: "flex-1",
                    })}
                  >
                    {t("addUser")}
                  </Link>
                  <Link
                    href={{
                      pathname: base,
                      query: { add: "guest", cat: c.id },
                    }}
                    className={buttonVariants({
                      variant: "outline",
                      size: "touch",
                      className: "flex-1",
                    })}
                  >
                    {t("addGuest")}
                  </Link>
                </div>
              )}
            </Accordion>
          );
        })}
      </section>
    </div>
  );
}
