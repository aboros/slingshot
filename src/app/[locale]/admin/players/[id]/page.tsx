import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/ds/submit-button";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  Accordion,
  BackLink,
  Badge,
  CheckRow,
  Field,
  LinkCard,
  Notice,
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
import {
  clearChild,
  linkPlayer,
  mergePlayer,
  transferOwner,
  updatePlayer,
} from "../actions";

const OK = new Set([
  "created",
  "saved",
  "childCleared",
  "linked",
  "merged",
  "transferred",
]);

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
  const existingId = typeof sp.existing === "string" ? sp.existing : "";
  const transfer = sp.transfer === "1";

  const supabase = await createClient();
  const { data: player } = await supabase
    .from("players")
    .select("id, display_name, country, is_child, user_id, legacy_id, owner_id")
    .eq("id", id)
    .maybeSingle();
  if (!player) notFound();
  const { data: noteRow } = await supabase
    .from("player_private_notes")
    .select("note")
    .eq("player_id", id)
    .maybeSingle();

  const countries = countryOptions(locale);
  const { data: staffRows } = await supabase.rpc("list_staff");
  const staff = staffRows ?? [];
  const staffName = (uid: string | null) => {
    const o = staff.find((x) => x.id === uid);
    return o ? (o.display_name ?? o.email) : null;
  };
  const ownerOf = (p: { user_id: string | null; owner_id: string | null }) =>
    p.user_id
      ? t("noOwner")
      : p.owner_id
        ? (staffName(p.owner_id) ?? t("ownerUnknown"))
        : t("noOwnerImported");

  // Merge: candidates by search, then the chosen target with its conflicts.
  const candidates = mq
    ? ((
        await supabase.rpc("search_players", {
          p_query: mq,
          p_exclude: id,
          p_limit: 20,
        })
      ).data ?? [])
    : [];
  const targetPlayer = target
    ? (
        await supabase
          .from("players")
          .select("id, display_name, is_child, user_id, legacy_id, owner_id")
          .eq("id", target)
          .maybeSingle()
      ).data
    : null;
  const existingPlayer = existingId
    ? (
        await supabase
          .from("players")
          .select("id, display_name, is_child, user_id, legacy_id")
          .eq("id", existingId)
          .maybeSingle()
      ).data
    : null;
  const countOf = async (pid: string) =>
    (
      await supabase
        .from("entries")
        .select("id", { count: "exact", head: true })
        .eq("player_id", pid)
    ).count ?? 0;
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
      <ResultFlash tone="success" message={t(`ok.${result}`)} />
    ) : result ? (
      <ResultFlash
        tone="error"
        message={
          t.has(`errors.${result}`) ? t(`errors.${result}`) : t("errors.error")
        }
      />
    ) : null;

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  type P = {
    is_child: boolean;
    user_id: string | null;
    legacy_id: number | string | null;
  };
  const badges = (p: P) => (
    <>
      {p.is_child && <Badge tone="draft">{t("child")}</Badge>}
      {p.user_id && <Badge tone="open">{t("linked")}</Badge>}
      {p.legacy_id && (
        <Badge tone="warn">
          {t("legacy")} {p.legacy_id}
        </Badge>
      )}
    </>
  );

  // --- The user already has a player: offer the merge (#14).
  if (existingPlayer && result === "user_already_linked") {
    return (
      <div className="flex flex-col gap-5">
        <BackLink href={`/admin/players/${id}`} className="-ml-2">
          {player.display_name}
        </BackLink>
        <PageHeader
          className="px-0"
          title={t("linkTitle")}
          subtitle={`${player.display_name}${player.legacy_id ? ` · ${t("legacy")} ${player.legacy_id}` : ""}`}
        />
        <Notice tone="warn" title={t("linkConflictTitle")}>
          {t("linkConflictBody")}
        </Notice>
        <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          <p className="text-label font-bold tracking-wide text-muted-foreground">
            {t("existingPlayer")}
          </p>
          <p className="text-lead font-bold">{existingPlayer.display_name}</p>
          <p className="flex gap-2">{badges(existingPlayer)}</p>
        </div>
        <Link
          href={{
            pathname: `/admin/players/${id}`,
            query: { target: existingPlayer.id },
          }}
          className={buttonVariants({ size: "primary" })}
        >
          {t("mergeIntoIt")}
        </Link>
        <Link
          href={`/admin/players/${id}`}
          className={buttonVariants({ variant: "outline", size: "primary" })}
        >
          {t("cancel")}
        </Link>
      </div>
    );
  }

  // --- Merge confirmation: two cards, direction explicit (#13).
  if (targetPlayer && conflicts.length === 0 && !player.user_id) {
    const [sourceN, targetN] = await Promise.all([
      countOf(id),
      countOf(targetPlayer.id),
    ]);
    const meta = (p: P & { owner_id: string | null }, n: number) =>
      [
        p.user_id ? t("linked") : t("noAccount"),
        p.legacy_id ? `${t("legacy")} ${p.legacy_id}` : null,
        t("tournamentsN", { n }),
        p.user_id ? t("noOwnerShort") : t("ownerShort", { name: ownerOf(p) }),
      ]
        .filter(Boolean)
        .join(" · ");
    return (
      <form action={mergePlayer} className="flex flex-col gap-5">
        {hidden}
        <input type="hidden" name="target" value={targetPlayer.id} />
        <BackLink href={`/admin/players/${id}`} className="-ml-2">
          {player.display_name}
        </BackLink>
        <h1 className="text-title font-bold tracking-tight">
          {t("mergePlayers")}
        </h1>
        <div className="flex flex-col gap-1 rounded-2xl bg-surface p-4">
          <p className="text-label font-bold tracking-wide text-miss">
            {t("willBeRemoved")}
          </p>
          <p className="text-lead font-bold">{player.display_name}</p>
          <p className="text-label text-muted-foreground">
            {meta(player, sourceN)}
          </p>
        </div>
        <p aria-hidden="true" className="text-center text-title">
          ↓
        </p>
        <div className="flex flex-col gap-1 rounded-2xl border-2 border-hit p-4">
          <p className="text-label font-bold tracking-wide text-hit-text">
            {t("stays")}
          </p>
          <p className="text-lead font-bold">{targetPlayer.display_name}</p>
          <p className="text-label text-muted-foreground">
            {meta(targetPlayer, targetN)}
          </p>
        </div>
        <Notice tone="info">
          {targetPlayer.user_id
            ? t("mergeOwnerAccount", { name: ownerOf(player) })
            : t("mergeOwnerGuest", {
                removed: ownerOf(player),
                kept: ownerOf(targetPlayer),
              })}
        </Notice>
        <p className="text-label text-muted-foreground">{t("mergeNote")}</p>
        <CheckRow name="confirm" required label={t("mergeUnderstand")} />
        <div className="flex gap-3">
          <Link
            href={`/admin/players/${id}`}
            className={buttonVariants({
              variant: "outline",
              size: "primary",
              className: "flex-1",
            })}
          >
            {t("cancel")}
          </Link>
          <SubmitButton variant="destructive" size="primary" className="flex-1">
            {t("mergeButton")}
          </SubmitButton>
        </div>
      </form>
    );
  }

  // --- Transfer ownership of a guest (#47).
  if (transfer && !player.user_id) {
    const { count } = await supabase
      .from("entries")
      .select("tournament_id", { count: "exact", head: true })
      .eq("player_id", id);
    const current = ownerOf(player);
    return (
      <form action={transferOwner} className="flex flex-col gap-5">
        {hidden}
        <BackLink href={`/admin/players/${id}`} className="-ml-2">
          {player.display_name}
        </BackLink>
        <PageHeader
          className="px-0"
          title={t("transferTitle")}
          subtitle={[t("guest"), t("tournamentsN", { n: count ?? 0 })].join(
            " · ",
          )}
        />
        <div className="flex flex-col gap-1 rounded-2xl bg-surface p-4">
          <p className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            {t("currentOwner")}
          </p>
          <p className="text-lead font-bold">{current}</p>
        </div>
        <Field label={t("transferTo")} htmlFor="owner" hint={t("transferHint")}>
          <select
            id="owner"
            name="owner"
            required
            defaultValue=""
            className={fieldControlClass}
          >
            <option value="" disabled>
              {t("transferChoose")}
            </option>
            {staff
              .filter((o) => o.id !== player.owner_id)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.display_name ?? o.email} (
                  {o.is_admin ? t("roleAdmin") : t("roleOrganiser")})
                </option>
              ))}
          </select>
        </Field>
        <CheckRow
          name="confirm"
          required
          label={
            player.owner_id
              ? t("transferUnderstand", { name: current })
              : t("transferUnderstandNone")
          }
        />
        <div className="flex gap-3">
          <Link
            href={`/admin/players/${id}`}
            className={buttonVariants({
              variant: "outline",
              size: "primary",
              className: "flex-1",
            })}
          >
            {t("cancel")}
          </Link>
          <SubmitButton size="primary" className="flex-1">
            {t("transferButton")}
          </SubmitButton>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink href="/admin/players" className="-ml-2">
        {t("back")}
      </BackLink>
      <PageHeader
        className="px-0"
        title={player.display_name}
        subtitle={
          <span className="mt-1 flex flex-wrap gap-2">{badges(player)}</span>
        }
      />
      {message}

      {!player.user_id && (
        <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          <p className="text-label font-bold tracking-wide text-muted-foreground uppercase">
            {t("ownerLabel")}
          </p>
          <p
            className={
              player.owner_id
                ? "text-lead font-bold"
                : "text-lead font-bold text-warn-text"
            }
          >
            {ownerOf(player)}
          </p>
          <Link
            href={{ pathname: `/admin/players/${id}`, query: { transfer: 1 } }}
            className={buttonVariants({ variant: "outline", size: "touch" })}
          >
            {t("transferLink")}
          </Link>
        </div>
      )}

      <Accordion title={t("detailsTitle")} subtitle={t("publicNotice")}>
        <form action={updatePlayer} className="flex flex-col gap-4 pt-1">
          {hidden}
          <Field label={t("displayName")} htmlFor="displayName">
            <input
              id="displayName"
              name="displayName"
              defaultValue={player.display_name}
              required
              maxLength={100}
              className={fieldControlClass}
            />
          </Field>
          <Field label={t("country")} htmlFor="country">
            <select
              id="country"
              name="country"
              defaultValue={player.country ?? ""}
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
            <Textarea
              id="note"
              name="note"
              defaultValue={noteRow?.note ?? ""}
              maxLength={1000}
            />
          </Field>
          <SubmitButton size="primary">{t("save")}</SubmitButton>
        </form>
      </Accordion>

      {player.is_child && (
        <form
          action={clearChild}
          className="flex flex-col gap-3 rounded-2xl border-[1.5px] p-4"
        >
          {hidden}
          <h2 className="text-body font-bold">{t("clearChildTitle")}</h2>
          <p className="text-label text-muted-foreground">
            {t("clearChildHint")}
          </p>
          <SubmitButton variant="outline" size="touch">
            {t("clearChild")}
          </SubmitButton>
        </form>
      )}

      {!player.user_id && (
        <Accordion title={t("linkTitle")}>
          <form action={linkPlayer} className="flex flex-col gap-3 pt-1">
            {hidden}
            {player.is_child ? (
              <p className="text-label text-muted-foreground">
                {t("linkChild")}
              </p>
            ) : (
              <>
                <Field
                  label={t("linkEmail")}
                  htmlFor="email"
                  hint={t("linkHint")}
                >
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    className={fieldControlClass}
                  />
                </Field>
                <SubmitButton size="primary">{t("linkButton")}</SubmitButton>
              </>
            )}
          </form>
        </Accordion>
      )}

      {!player.user_id && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lead font-bold">{t("mergeTitle")}</h2>
          <p className="text-label text-muted-foreground">{t("mergeHint")}</p>
          <form role="search">
            <SearchField
              name="mq"
              defaultValue={mq}
              placeholder={t("mergeSearch")}
              aria-label={t("mergeSearch")}
            />
          </form>
          {candidates.length > 0 && (
            <ul className="flex flex-col gap-3">
              {candidates.map((c) => (
                <li key={c.id}>
                  <LinkCard
                    href={{
                      pathname: `/admin/players/${id}`,
                      query: { mq, target: c.id },
                    }}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-body font-semibold">
                        {c.display_name}
                      </span>
                      {badges(c)}
                    </span>
                    <span className="text-label text-muted-foreground">
                      {t("mergeInto")}
                    </span>
                  </LinkCard>
                </li>
              ))}
            </ul>
          )}
          {targetPlayer && conflicts.length > 0 && (
            <Notice tone="error" title={t("mergeConflictsTitle")}>
              <p>{t("mergeConflictsBody")}</p>
              <ul className="mt-2 list-disc pl-5">
                {conflicts.map((c, i) => (
                  <li key={i}>
                    {c.tournament_name} ({c.tournament_status}, {c.category})
                  </li>
                ))}
              </ul>
            </Notice>
          )}
        </section>
      )}
    </div>
  );
}
