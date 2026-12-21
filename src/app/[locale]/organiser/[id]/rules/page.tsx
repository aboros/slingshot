import { getTranslations, setRequestLocale } from "next-intl/server";
import { SubmitButton } from "@/components/ds/submit-button";
import {
  CheckRow,
  ChipLink,
  Field,
  Notice,
  ResultFlash,
  RadioCard,
  fieldControlClass,
} from "@/components/ds";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addCategory, copyRules, removeCategory } from "../../actions";
import { RulesEditor } from "./rules-editor";

const OK = new Set(["categoryAdded", "categoryRemoved", "rulesCopied"]);

export default async function RulesPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/rules">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const tc = await getTranslations("Categories");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const view = sp.view === "add" || sp.view === "copy" ? sp.view : "edit";
  const viewer = (await getViewer())!;

  const supabase = await createClient();
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("status")
    .eq("id", id)
    .single();
  const { data: categories } = await supabase
    .from("categories")
    .select("id, kind, name, position")
    .eq("tournament_id", id)
    .order("position");
  const ids = (categories ?? []).map((c) => c.id);
  const { data: rounds } = await supabase
    .from("rounds")
    .select("category_id, round_number, target_line, multiplier, is_wsa")
    .in("category_id", ids)
    .order("round_number");
  const { data: points } = await supabase
    .from("category_points")
    .select("category_id, target_type, points")
    .in("category_id", ids);

  // Rules are locked from Live on, except for admins (changes are logged).
  const locked =
    tournament!.status === "live" || tournament!.status === "finished";
  const editable = !locked || viewer.isAdmin;
  const labelOf = (c: { kind: string | null; name: string | null }) =>
    c.kind ? tc(c.kind as "men" | "women" | "kids") : (c.name ?? "");
  const list = categories ?? [];
  const selected = list.find((c) => c.id === sp.cat) ?? list[0] ?? null;
  const usedKinds = new Set(list.map((c) => c.kind).filter(Boolean));
  const freeKinds = (["men", "women", "kids"] as const).filter(
    (k) => !usedKinds.has(k),
  );
  const roundsOf = (cid: string) =>
    (rounds ?? []).filter((r) => r.category_id === cid);
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const base = `/organiser/${id}/rules`;

  const message = result && (
    <ResultFlash
      tone={OK.has(result) ? "success" : "error"}
      message={
        t.has(`results.${result}`) ? t(`results.${result}`) : t("results.error")
      }
    />
  );
  const locknote = locked && (
    <Notice tone="warn">
      {viewer.isAdmin ? t("rulesLockedAdmin") : t("rulesLocked")}
    </Notice>
  );

  // "Copy rules from" cards: other categories, or (when adding) the starting rules.
  const sourceCards = (exclude: string | null, withStarting: boolean) => (
    <div className="flex flex-col gap-3">
      {withStarting && (
        <RadioCard
          name="copyFrom"
          value=""
          defaultChecked
          title={t("startingRules")}
          subtitle={t("startingRulesMeta")}
        />
      )}
      {list
        .filter((c) => c.id !== exclude)
        .map((c, i) => {
          const rs = roundsOf(c.id);
          return (
            <RadioCard
              key={c.id}
              name={withStarting ? "copyFrom" : "from"}
              value={c.id}
              required={!withStarting}
              defaultChecked={!withStarting && i === 0}
              title={labelOf(c)}
              subtitle={t("copyMeta", {
                rounds: rs.length,
                wsa: rs.filter((r) => r.is_wsa).length,
              })}
            />
          );
        })}
    </div>
  );

  // --- Add category.
  if (view === "add" && !locked) {
    return (
      <form action={addCategory} className="flex flex-col gap-5">
        {hidden}
        <h2 className="text-title font-bold tracking-tight">
          {t("addCategory")}
        </h2>
        <Field label={t("categoryType")} htmlFor="kind">
          <select
            id="kind"
            name="kind"
            defaultValue={freeKinds[0] ?? "custom"}
            className={fieldControlClass}
          >
            {freeKinds.map((k) => (
              <option key={k} value={k}>
                {tc(k)}
              </option>
            ))}
            <option value="custom">{t("customCategory")}</option>
          </select>
        </Field>
        <Field label={t("customName")} htmlFor="cname" hint={t("customHint")}>
          <input
            id="cname"
            name="name"
            maxLength={100}
            className={fieldControlClass}
          />
        </Field>
        <fieldset className="flex flex-col gap-3">
          <legend className="text-body font-semibold">{t("copyFrom")}</legend>
          <p className="text-label text-muted-foreground">{t("copyHint")}</p>
          {sourceCards(null, true)}
        </fieldset>
        <Notice tone="warn">{t("wsaCopyNote")}</Notice>
        <div className="flex gap-3">
          <Link
            href={base}
            className={buttonVariants({
              variant: "outline",
              size: "primary",
              className: "flex-1",
            })}
          >
            {t("cancel")}
          </Link>
          <SubmitButton size="primary" className="flex-1">
            {t("addCategoryButton")}
          </SubmitButton>
        </div>
      </form>
    );
  }

  // --- Copy rules into an existing category.
  if (view === "copy" && !locked && selected && list.length > 1) {
    return (
      <form action={copyRules} className="flex flex-col gap-5">
        {hidden}
        <input type="hidden" name="categoryId" value={selected.id} />
        <h2 className="text-title font-bold tracking-tight">
          {t("copyTitle", { category: labelOf(selected) })}
        </h2>
        <fieldset className="flex flex-col gap-3">
          <legend className="text-body font-semibold">{t("copyFrom")}</legend>
          <p className="text-label text-muted-foreground">{t("copyHint")}</p>
          {sourceCards(selected.id, false)}
        </fieldset>
        <Notice tone="warn">{t("wsaCopyNote")}</Notice>
        <CheckRow
          name="confirm"
          required
          label={t("copyConfirm", { category: labelOf(selected) })}
        />
        <div className="flex gap-3">
          <Link
            href={{ pathname: base, query: { cat: selected.id } }}
            className={buttonVariants({
              variant: "outline",
              size: "primary",
              className: "flex-1",
            })}
          >
            {t("cancel")}
          </Link>
          <SubmitButton size="primary" className="flex-1">
            {t("copyButton")}
          </SubmitButton>
        </div>
      </form>
    );
  }

  // --- Edit the rules of one category.
  return (
    <div className="flex flex-col gap-5">
      {message}
      {locknote}
      <nav
        aria-label={t("categoriesNav")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {list.map((c) => (
          <ChipLink
            key={c.id}
            href={{ pathname: base, query: { cat: c.id } }}
            selected={c.id === selected?.id}
          >
            {labelOf(c)}
          </ChipLink>
        ))}
        {!locked && (
          <ChipLink href={{ pathname: base, query: { view: "add" } }}>
            {t("addChip")}
          </ChipLink>
        )}
        {!locked && list.length > 1 && selected && (
          <ChipLink
            href={{ pathname: base, query: { view: "copy", cat: selected.id } }}
          >
            {t("copyChip")}
          </ChipLink>
        )}
      </nav>

      {selected && (
        <>
          <RulesEditor
            key={selected.id}
            categoryId={selected.id}
            categoryLabel={labelOf(selected)}
            wsaAllowed={selected.kind === "men" || selected.kind === "women"}
            disabled={!editable}
            initialPoints={Object.fromEntries(
              (points ?? [])
                .filter((p) => p.category_id === selected.id)
                .map((p) => [p.target_type, p.points]),
            )}
            initialRounds={roundsOf(selected.id).map((r) => ({
              line: r.target_line,
              multiplier: r.multiplier as 1 | 2 | 3,
              isWsa: r.is_wsa,
            }))}
          />
          {editable && !locked && (
            <form action={removeCategory}>
              {hidden}
              <input type="hidden" name="categoryId" value={selected.id} />
              <SubmitButton
                variant="danger-outline"
                size="touch"
                className="w-full"
              >
                {t("removeCategory")}
              </SubmitButton>
            </form>
          )}
        </>
      )}
    </div>
  );
}
