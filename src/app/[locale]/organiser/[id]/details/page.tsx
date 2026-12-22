import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  CheckRow,
  ChevronRightIcon,
  DirtyForm,
  Field,
  fieldControlClass,
} from "@/components/ds";
import { SubmitButton } from "@/components/ds/submit-button";
import { StatusBadge } from "@/components/status-badge";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  deleteTournament,
  duplicateTournament,
  updateTournament,
} from "../../actions";
import { OrganiserResult } from "../result";
import { SheetButton } from "./sheet-button";

export default async function ManageDetailsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]/details">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const { result } = await searchParams;

  const supabase = await createClient();
  const { data: x } = await supabase
    .from("tournaments")
    .select("name, event_date, venue, status")
    .eq("id", id)
    .maybeSingle();
  if (!x) notFound();

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  // A new result closes an open sheet, so the message is not hidden under it.
  const sheetKey = typeof result === "string" ? result : "";

  return (
    <div className="flex flex-col gap-4">
      <OrganiserResult result={result} />

      <Link
        href={`/organiser/${id}`}
        className="flex min-h-touch items-center gap-3 rounded-lg bg-surface px-4 py-2 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
      >
        <StatusBadge status={x.status} />
        <span className="flex-1 text-right text-label font-semibold">
          {t("manageStatus")}
        </span>
        <ChevronRightIcon className="size-5" />
      </Link>

      <DirtyForm action={updateTournament} className="flex flex-col gap-4">
        {hidden}
        <Field label={t("name")} htmlFor="name">
          <input
            id="name"
            name="name"
            defaultValue={x.name}
            required
            maxLength={200}
            className={fieldControlClass}
          />
        </Field>
        <Field label={t("date")} htmlFor="date">
          <input
            id="date"
            name="date"
            type="date"
            defaultValue={x.event_date}
            required
            className={fieldControlClass}
          />
        </Field>
        <Field label={t("venue")} htmlFor="venue">
          <input
            id="venue"
            name="venue"
            defaultValue={x.venue ?? ""}
            maxLength={200}
            className={fieldControlClass}
          />
        </Field>
      </DirtyForm>

      <div className="flex gap-2.5 pt-2">
        <SheetButton
          key={`duplicate-${sheetKey}`}
          label={t("duplicateButton")}
          title={t("duplicate")}
          cancelLabel={t("cancel")}
          variant="outline"
        >
          <p className="text-label text-muted-foreground">
            {t("duplicateHint")}
          </p>
          <form action={duplicateTournament} className="flex flex-col gap-4">
            {hidden}
            <Field label={t("name")} htmlFor="dname">
              <input
                id="dname"
                name="name"
                defaultValue={`${x.name} (${t("copy")})`}
                required
                maxLength={200}
                className={fieldControlClass}
              />
            </Field>
            <Field label={t("date")} htmlFor="ddate">
              <input
                id="ddate"
                name="date"
                type="date"
                defaultValue={x.event_date}
                required
                className={fieldControlClass}
              />
            </Field>
            <input type="hidden" name="venue" value="" />
            <SubmitButton size="primary">{t("duplicateButton")}</SubmitButton>
          </form>
        </SheetButton>

        {x.status === "draft" && (
          <SheetButton
            key={`delete-${sheetKey}`}
            label={t("deleteOpen")}
            title={t("delete")}
            cancelLabel={t("cancel")}
            variant="danger-outline"
          >
            <form action={deleteTournament} className="flex flex-col gap-3">
              {hidden}
              <CheckRow name="confirm" required label={t("deleteConfirm")} />
              <SubmitButton variant="danger-outline" size="touch">
                {t("deleteButton")}
              </SubmitButton>
            </form>
          </SheetButton>
        )}
      </div>
    </div>
  );
}
