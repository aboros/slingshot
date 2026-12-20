import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  CheckRow,
  Field,
  Notice,
  fieldControlClass,
} from "@/components/ds";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  approveTournament,
  deleteTournament,
  duplicateTournament,
  finishTournament,
  reopenTournament,
  requestApproval,
  startTournament,
  undoStartTournament,
  updateTournament,
} from "../actions";

const OK = new Set([
  "created",
  "saved",
  "requested",
  "withdrawn",
  "approved",
  "started",
  "finished",
  "reopened",
  "startUndone",
  "duplicated",
]);

export default async function ManageOverviewPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organiser/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Organiser");
  const sp = await searchParams;
  const result = typeof sp.result === "string" ? sp.result : null;
  const viewer = (await getViewer())!;

  const supabase = await createClient();
  const { data: x } = await supabase
    .from("tournaments")
    .select("id, name, event_date, venue, status, approval_requested_at")
    .eq("id", id)
    .maybeSingle();
  if (!x) notFound();
  const { count: entryCount } = await supabase
    .from("entries")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", id);

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const confirm = (key: string) => (
    <CheckRow name="confirm" required label={t(key)} />
  );
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));

  return (
    <div className="flex flex-col gap-5">
      {result && (
        <Notice tone={OK.has(result) ? "ok" : "error"}>
          {t.has(`results.${result}`)
            ? t(`results.${result}`)
            : t("results.error")}
        </Notice>
      )}

      <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
        <h2 className="text-body font-bold">{t("lifecycle")}</h2>
        {x.status === "draft" && (
          <>
            <p className="text-label text-muted-foreground">
              {x.approval_requested_at
                ? t("waitingApproval", { date: when(x.approval_requested_at) })
                : t("draftHint")}
            </p>
            {!x.approval_requested_at ? (
              <form action={requestApproval}>
                {hidden}
                <Button type="submit" size="primary" className="w-full">
                  {t("requestApproval")}
                </Button>
              </form>
            ) : (
              <form action={requestApproval}>
                {hidden}
                <input type="hidden" name="withdraw" value="1" />
                <Button
                  type="submit"
                  variant="outline"
                  size="touch"
                  className="w-full"
                >
                  {t("withdrawRequest")}
                </Button>
              </form>
            )}
            {viewer.isAdmin && (
              <form action={approveTournament}>
                {hidden}
                <Button type="submit" size="primary" className="w-full">
                  {t("approve")}
                </Button>
              </form>
            )}
          </>
        )}
        {x.status === "open" && (
          <form action={startTournament} className="flex flex-col gap-3">
            {hidden}
            <p className="text-label text-muted-foreground">{t("openHint")}</p>
            {confirm("startConfirm")}
            <Button type="submit" size="primary">
              {t("start")}
            </Button>
          </form>
        )}
        {x.status === "live" && (
          <div className="flex flex-col gap-3">
            <p className="text-label text-muted-foreground">{t("liveHint")}</p>
            <form action={finishTournament}>
              {hidden}
              <Button type="submit" size="primary" className="w-full">
                {t("finish")}
              </Button>
            </form>
            {viewer.isAdmin && (
              <form
                action={undoStartTournament}
                className="flex flex-col gap-3"
              >
                {hidden}
                <p className="text-label text-muted-foreground">
                  {t("undoStartHint")}
                </p>
                {confirm("undoStartConfirm")}
                <Button type="submit" variant="outline" size="touch">
                  {t("undoStart")}
                </Button>
              </form>
            )}
          </div>
        )}
        {x.status === "finished" && (
          <div className="flex flex-col gap-3">
            <p className="text-label text-muted-foreground">
              {t("finishedHint")}
            </p>
            {viewer.isAdmin && (
              <form action={reopenTournament}>
                {hidden}
                <Button
                  type="submit"
                  variant="outline"
                  size="touch"
                  className="w-full"
                >
                  {t("reopen")}
                </Button>
              </form>
            )}
          </div>
        )}
        <p className="text-label text-muted-foreground">
          {t("entryCount", { count: entryCount ?? 0 })}
        </p>
      </section>

      <Accordion title={t("details")}>
        <form action={updateTournament} className="flex flex-col gap-4 pt-1">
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
          <Button type="submit" size="primary">
            {t("save")}
          </Button>
        </form>
      </Accordion>

      <Accordion title={t("duplicate")} subtitle={t("duplicateHint")}>
        <form action={duplicateTournament} className="flex flex-col gap-4 pt-1">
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
          <Button type="submit" variant="outline" size="touch">
            {t("duplicateButton")}
          </Button>
        </form>
      </Accordion>

      {x.status === "draft" && (
        <form
          action={deleteTournament}
          className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-miss p-4"
        >
          {hidden}
          <h2 className="text-body font-bold">{t("delete")}</h2>
          {confirm("deleteConfirm")}
          <Button type="submit" variant="danger-outline" size="touch">
            {t("deleteButton")}
          </Button>
        </form>
      )}
    </div>
  );
}
