import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  BackLink,
  CheckRow,
  Field,
  Notice,
  PageHeader,
  ResultFlash,
  fieldControlClass,
} from "@/components/ds";
import { SubmitButton } from "@/components/ds/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth";
import { countryOptions } from "@/lib/countries";
import { createClient } from "@/lib/supabase/server";
import { removeGuest, saveGuest } from "../actions";

const OK = new Set(["saved"]);
const GENERIC = new Set(["men", "women", "kids"]);

/**
 * Guest detail. The owner and admins edit and remove; any other organiser who
 * can see the guest (it is entered in one of their tournaments) reads it and
 * is told to ask the owner or an admin. The database is the real enforcement.
 */
export default async function GuestPage({
  params,
  searchParams,
}: PageProps<"/[locale]/guests/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Guests");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const viewer = await requireViewer(locale);
  const supabase = await createClient();

  const { data: player } = await supabase
    .from("players")
    .select("id, display_name, country, is_child, user_id, owner_id")
    .eq("id", id)
    .maybeSingle();
  // Accounts are not guests; a guest the caller cannot see does not exist for them.
  if (!player || player.user_id) notFound();

  const isOwner = player.owner_id === viewer.id;
  const canEdit = viewer.isAdmin || (viewer.isOrganiser && isOwner);

  const [{ data: tournaments }, counts, ownerName] = await Promise.all([
    supabase.rpc("guest_tournaments", { p_player: id }),
    canEdit
      ? supabase.rpc("guest_entry_counts", { p_ids: [id] })
      : Promise.resolve({ data: null }),
    (async () => {
      if (!player.owner_id || isOwner) return null;
      if (viewer.isAdmin) {
        const { data } = await supabase.rpc("list_staff");
        const o = (data ?? []).find((s) => s.id === player.owner_id);
        return o ? (o.display_name ?? o.email) : null;
      }
      const { data } = await supabase.rpc("guest_owner_names", {
        p_ids: [player.owner_id],
      });
      return data?.[0]?.display_name ?? null;
    })(),
  ]);
  const entryCount = Number(counts.data?.[0]?.entries ?? 0);
  const tournamentCount = Number(counts.data?.[0]?.tournaments ?? 0);

  const countries = countryOptions(locale);
  const countryName = player.country
    ? (countries.find((c) => c.code === player.country)?.name ?? player.country)
    : null;
  const ownerLabel = isOwner
    ? t("ownerYou")
    : (ownerName ?? (player.owner_id ? t("ownerOther") : t("ownerNone")));

  const message =
    result && OK.has(result) ? (
      <ResultFlash tone="success" message={t(`results.${result}`)} />
    ) : result ? (
      <ResultFlash
        tone="error"
        message={
          t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")
        }
      />
    ) : null;

  const entered = (tournaments ?? []).map((x) => {
    const who = x.owner_id === viewer.id ? t("yours") : null;
    const category = GENERIC.has(x.category ?? "")
      ? tc(x.category as "men" | "women" | "kids")
      : x.category;
    return { ...x, who, category };
  });

  return (
    <div className="flex flex-col gap-5">
      <BackLink href="/guests" className="-ml-2">
        {t("back")}
      </BackLink>
      <PageHeader
        className="px-0"
        title={player.display_name}
        subtitle={[t("kindGuest"), countryName, player.is_child && t("child")]
          .filter(Boolean)
          .join(" · ")}
      />
      {message}

      <div
        className={`flex flex-col gap-1 rounded-2xl p-4 ${isOwner ? "bg-brand-soft" : "bg-surface"}`}
      >
        <p className="text-label font-bold tracking-wide text-muted-foreground uppercase">
          {t("ownerLabel")}
        </p>
        <p className="text-lead font-bold">{ownerLabel}</p>
        <p className="text-body text-muted-foreground">
          {canEdit
            ? isOwner
              ? t("ownerCanEdit")
              : t("adminCanEdit")
            : t("ownerReadOnly")}
        </p>
      </div>

      <form action={saveGuest} className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <Field label={t("name")} htmlFor="displayName">
          <input
            id="displayName"
            name="displayName"
            defaultValue={player.display_name}
            required
            maxLength={100}
            disabled={!canEdit}
            className={fieldControlClass}
          />
        </Field>
        <Field label={t("country")} htmlFor="country">
          <select
            id="country"
            name="country"
            defaultValue={player.country ?? ""}
            disabled={!canEdit}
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

        <section className="flex flex-col gap-2">
          <h2 className="text-body font-bold">{t("enteredIn")}</h2>
          {entered.length === 0 ? (
            <p className="text-body text-muted-foreground">{t("notEntered")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {entered.map((x, i) => (
                <li
                  key={`${x.tournament_id}-${i}`}
                  className="flex items-center gap-3 rounded-xl border-[1.5px] px-4 py-3"
                >
                  <span className="min-w-0 flex-1 text-body">
                    {x.name}
                    {x.who && (
                      <span className="text-muted-foreground"> ({x.who})</span>
                    )}
                  </span>
                  <span className="text-label text-muted-foreground">
                    {x.category}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {canEdit ? (
          <SubmitButton size="primary">{t("save")}</SubmitButton>
        ) : (
          <Notice tone="warn">
            {ownerName ? t("askOwner", { name: ownerName }) : t("askAdmin")}
          </Notice>
        )}
      </form>

      {canEdit && (
        <form action={removeGuest} className="flex flex-col gap-3">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={id} />
          {entryCount > 0 ? (
            <>
              <Notice tone="warn">
                {t("removeBlocked", { n: tournamentCount })}
              </Notice>
              <SubmitButton variant="outline" size="primary" disabled>
                {t("remove")}
              </SubmitButton>
            </>
          ) : (
            <>
              <CheckRow name="confirm" required label={t("removeConfirm")} />
              <SubmitButton variant="danger-outline" size="primary">
                {t("remove")}
              </SubmitButton>
            </>
          )}
        </form>
      )}

      {viewer.isAdmin && (
        <Link
          href={`/admin/players/${id}`}
          className={buttonVariants({ variant: "outline", size: "touch" })}
        >
          {t("adminPage")}
        </Link>
      )}
    </div>
  );
}
