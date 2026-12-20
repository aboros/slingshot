import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Accordion,
  Badge,
  Field,
  Notice,
  fieldControlClass,
} from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
  const pickerPlayers: PickerPlayer[] = [];
  if (open) {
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
  const cats = categories ?? [];

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <Notice tone={OK.has(result) ? "ok" : "error"}>
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
        </Notice>
      )}
      {!open && <Notice tone="warn">{t("entriesLocked")}</Notice>}

      {open && cats.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lead font-bold">{t("addExisting")}</h2>
          <PlayerPicker
            tournamentId={id}
            categories={cats.map((c) => ({ id: c.id, label: label(c) }))}
            players={pickerPlayers}
            entered={entered}
          />
        </section>
      )}

      <section className="flex flex-col gap-3">
        {cats.map((c) => {
          const list = (entries ?? []).filter((e) => e.category_id === c.id);
          return (
            <Accordion
              key={c.id}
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
                    <li
                      key={e.id}
                      className="flex min-h-touch items-center justify-between gap-3"
                    >
                      <span className="flex flex-wrap items-center gap-2 text-body">
                        <span className="font-semibold">
                          {e.players?.display_name}
                        </span>
                        {e.players?.country && (
                          <span className="text-label text-muted-foreground">
                            {names.get(e.players.country) ?? e.players.country}
                          </span>
                        )}
                        {e.players?.is_child && (
                          <Badge tone="warn">{t("child")}</Badge>
                        )}
                      </span>
                      {open && (
                        <form action={removeEntry}>
                          {hidden}
                          <input type="hidden" name="entryId" value={e.id} />
                          <Button
                            type="submit"
                            variant="danger-outline"
                            size="touch"
                          >
                            {t("removeEntry")}
                          </Button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Accordion>
          );
        })}
      </section>

      {open && cats.length > 0 && (
        <Accordion title={t("addGuest")} subtitle={t("publicNotice")}>
          <form action={addGuestEntry} className="flex flex-col gap-4 pt-1">
            {hidden}
            <Field label={t("displayName")} htmlFor="gname">
              <input
                id="gname"
                name="displayName"
                required
                maxLength={100}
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
            <Field label={t("category")} htmlFor="gcat" hint={t("kidsHint")}>
              <select
                id="gcat"
                name="categoryId"
                required
                className={fieldControlClass}
              >
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit" size="primary">
              {t("addGuestButton")}
            </Button>
          </form>
        </Accordion>
      )}
    </div>
  );
}
