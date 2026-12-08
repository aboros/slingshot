import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addCategory, removeCategory } from "../../actions";
import { RulesEditor } from "./rules-editor";

const OK = new Set(["categoryAdded", "categoryRemoved"]);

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
  const usedKinds = new Set(
    (categories ?? []).map((c) => c.kind).filter(Boolean),
  );
  const freeKinds = (["men", "women", "kids"] as const).filter(
    (k) => !usedKinds.has(k),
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
      {locked && (
        <p className="rounded-lg border p-3 text-sm">
          {viewer.isAdmin ? t("rulesLockedAdmin") : t("rulesLocked")}
        </p>
      )}

      {(categories ?? []).map((c) => (
        <section
          key={c.id}
          className="flex flex-col gap-3 rounded-lg border p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {c.kind ? tc(c.kind) : c.name}
            </h2>
            {editable && !locked && (
              <form action={removeCategory}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="categoryId" value={c.id} />
                <Button type="submit" variant="outline" size="sm">
                  {t("removeCategory")}
                </Button>
              </form>
            )}
          </div>
          <RulesEditor
            categoryId={c.id}
            wsaAllowed={c.kind === "men" || c.kind === "women"}
            disabled={!editable}
            initialPoints={Object.fromEntries(
              (points ?? [])
                .filter((p) => p.category_id === c.id)
                .map((p) => [p.target_type, p.points]),
            )}
            initialRounds={(rounds ?? [])
              .filter((r) => r.category_id === c.id)
              .map((r) => ({
                line: r.target_line,
                multiplier: r.multiplier as 1 | 2 | 3,
                isWsa: r.is_wsa,
              }))}
          />
        </section>
      ))}

      {!locked && (
        <form
          action={addCategory}
          className="flex flex-col gap-3 rounded-lg border p-4"
        >
          <h2 className="text-lg font-semibold">{t("addCategory")}</h2>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={id} />
          <div className="flex flex-col gap-2">
            <Label htmlFor="kind">{t("categoryType")}</Label>
            <NativeSelect
              id="kind"
              name="kind"
              defaultValue={freeKinds[0] ?? "custom"}
            >
              {freeKinds.map((k) => (
                <option key={k} value={k}>
                  {tc(k)}
                </option>
              ))}
              <option value="custom">{t("customCategory")}</option>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="cname">{t("customName")}</Label>
            <Input id="cname" name="name" maxLength={100} />
            <p className="text-sm text-muted-foreground">{t("customHint")}</p>
          </div>
          <div>
            <Button type="submit">{t("addCategoryButton")}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
