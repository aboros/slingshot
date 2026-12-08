import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { clearChild, linkPlayer, mergePlayer, updatePlayer } from "../actions";

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const OK = new Set(["created", "saved", "childCleared", "linked", "merged"]);

export default async function AdminPlayerPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/players/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("AdminPlayers");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const mq = typeof sp.mq === "string" ? sp.mq.trim() : "";
  const target = typeof sp.target === "string" ? sp.target : "";

  const supabase = await createClient();
  const { data: player } = await supabase
    .from("players")
    .select("id, display_name, country, is_child, user_id, legacy_id")
    .eq("id", id)
    .maybeSingle();
  if (!player) notFound();
  const { data: noteRow } = await supabase
    .from("player_private_notes")
    .select("note")
    .eq("player_id", id)
    .maybeSingle();

  const countries = countryOptions(locale);

  // Merge: candidates by search, then the chosen target with its conflicts.
  const candidates = mq
    ? ((
        await supabase
          .from("players")
          .select("id, display_name, country")
          .neq("id", id)
          .ilike("display_name", `%${escapeLike(mq)}%`)
          .order("display_name")
          .limit(20)
      ).data ?? [])
    : [];
  const targetPlayer = target
    ? (
        await supabase
          .from("players")
          .select("id, display_name")
          .eq("id", target)
          .maybeSingle()
      ).data
    : null;
  const conflicts = targetPlayer
    ? ((
        await supabase.rpc("merge_conflicts", {
          p_source: id,
          p_target: targetPlayer.id,
        })
      ).data ?? [])
    : [];

  const message =
    result && OK.has(result) ? (
      <p role="status" className="text-sm text-green-700 dark:text-green-400">
        {t(`ok.${result}`)}
      </p>
    ) : result ? (
      <p role="alert" className="text-sm text-destructive">
        {t.has(`errors.${result}`) ? t(`errors.${result}`) : t("errors.error")}
      </p>
    ) : null;

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/players"
          className={buttonVariants({ variant: "outline" })}
        >
          {t("back")}
        </Link>
      </div>
      <h1 className="text-2xl font-semibold">{player.display_name}</h1>
      {message}
      <p className="flex flex-wrap gap-2 text-sm text-muted-foreground">
        {player.is_child && (
          <span className="rounded bg-muted px-1.5 py-0.5">{t("child")}</span>
        )}
        {player.user_id && (
          <span className="rounded bg-muted px-1.5 py-0.5">{t("linked")}</span>
        )}
        {player.legacy_id && (
          <span className="rounded bg-muted px-1.5 py-0.5">
            {t("legacy")} {player.legacy_id}
          </span>
        )}
      </p>

      <form
        action={updatePlayer}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        {hidden}
        <p className="text-sm text-muted-foreground">{t("publicNotice")}</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="displayName">{t("displayName")}</Label>
          <Input
            id="displayName"
            name="displayName"
            defaultValue={player.display_name}
            required
            maxLength={100}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="country">{t("country")}</Label>
          <NativeSelect
            id="country"
            name="country"
            defaultValue={player.country ?? ""}
          >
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
          <Textarea
            id="note"
            name="note"
            defaultValue={noteRow?.note ?? ""}
            maxLength={1000}
          />
          <p className="text-sm text-muted-foreground">{t("noteHint")}</p>
        </div>
        <div>
          <Button type="submit">{t("save")}</Button>
        </div>
      </form>

      {player.is_child && (
        <form
          action={clearChild}
          className="flex flex-col gap-2 rounded-lg border p-4"
        >
          {hidden}
          <h2 className="text-lg font-semibold">{t("clearChildTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("clearChildHint")}</p>
          <div>
            <Button type="submit" variant="outline">
              {t("clearChild")}
            </Button>
          </div>
        </form>
      )}

      {!player.user_id && (
        <form
          action={linkPlayer}
          className="flex flex-col gap-2 rounded-lg border p-4"
        >
          {hidden}
          <h2 className="text-lg font-semibold">{t("linkTitle")}</h2>
          {player.is_child ? (
            <p className="text-sm text-muted-foreground">{t("linkChild")}</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t("linkHint")}</p>
              <Label htmlFor="email">{t("linkEmail")}</Label>
              <Input id="email" name="email" type="email" required />
              <div>
                <Button type="submit">{t("linkButton")}</Button>
              </div>
            </>
          )}
        </form>
      )}

      {!player.user_id && (
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">{t("mergeTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("mergeHint")}</p>
          <form className="flex gap-2" role="search">
            <Input
              name="mq"
              defaultValue={mq}
              placeholder={t("mergeSearch")}
              aria-label={t("mergeSearch")}
            />
            <Button type="submit" variant="outline">
              {t("searchButton")}
            </Button>
          </form>
          {candidates.length > 0 && (
            <ul className="flex flex-col gap-2">
              {candidates.map((c) => (
                <li key={c.id}>
                  <Link
                    href={{
                      pathname: `/admin/players/${id}`,
                      query: { mq, target: c.id },
                    }}
                    className="flex justify-between rounded-lg border p-2 hover:bg-muted"
                  >
                    <span>{c.display_name}</span>
                    <span className="text-sm text-muted-foreground">
                      {t("mergeInto")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {targetPlayer && conflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-destructive p-3"
            >
              <p className="font-medium">{t("mergeConflictsTitle")}</p>
              <p className="text-sm">{t("mergeConflictsBody")}</p>
              <ul className="mt-2 list-disc pl-5 text-sm">
                {conflicts.map((c, i) => (
                  <li key={i}>
                    {c.tournament_name} ({c.tournament_status}, {c.category})
                  </li>
                ))}
              </ul>
            </div>
          )}
          {targetPlayer && conflicts.length === 0 && (
            <form action={mergePlayer} className="flex flex-col gap-3">
              {hidden}
              <input type="hidden" name="target" value={targetPlayer.id} />
              <p className="font-medium">
                {t("mergeSummary", {
                  source: player.display_name,
                  target: targetPlayer.display_name,
                })}
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="confirm"
                  className="size-4"
                  required
                />
                {t("mergeConfirm")}
              </label>
              <div>
                <Button type="submit" variant="destructive">
                  {t("mergeButton")}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
