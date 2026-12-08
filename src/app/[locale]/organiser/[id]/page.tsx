import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="confirm" required className="mt-1 size-4" />
      {t(key)}
    </label>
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

      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">{t("lifecycle")}</h2>
        {x.status === "draft" && (
          <>
            <p className="text-sm text-muted-foreground">
              {x.approval_requested_at
                ? t("waitingApproval", {
                    date: new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(x.approval_requested_at)),
                  })
                : t("draftHint")}
            </p>
            <div className="flex flex-wrap gap-2">
              {!x.approval_requested_at ? (
                <form action={requestApproval}>
                  {hidden}
                  <Button type="submit">{t("requestApproval")}</Button>
                </form>
              ) : (
                <form action={requestApproval}>
                  {hidden}
                  <input type="hidden" name="withdraw" value="1" />
                  <Button type="submit" variant="outline">
                    {t("withdrawRequest")}
                  </Button>
                </form>
              )}
              {viewer.isAdmin && (
                <form action={approveTournament}>
                  {hidden}
                  <Button type="submit">{t("approve")}</Button>
                </form>
              )}
            </div>
          </>
        )}
        {x.status === "open" && (
          <form action={startTournament} className="flex flex-col gap-3">
            {hidden}
            <p className="text-sm text-muted-foreground">{t("openHint")}</p>
            {confirm("startConfirm")}
            <div>
              <Button type="submit">{t("start")}</Button>
            </div>
          </form>
        )}
        {x.status === "live" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t("liveHint")}</p>
            <form action={finishTournament}>
              {hidden}
              <Button type="submit">{t("finish")}</Button>
            </form>
            {viewer.isAdmin && (
              <form
                action={undoStartTournament}
                className="flex flex-col gap-2"
              >
                {hidden}
                <p className="text-sm text-muted-foreground">
                  {t("undoStartHint")}
                </p>
                {confirm("undoStartConfirm")}
                <div>
                  <Button type="submit" variant="outline">
                    {t("undoStart")}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
        {x.status === "finished" && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">{t("finishedHint")}</p>
            {viewer.isAdmin && (
              <form action={reopenTournament}>
                {hidden}
                <Button type="submit" variant="outline">
                  {t("reopen")}
                </Button>
              </form>
            )}
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          {t("entryCount", { count: entryCount ?? 0 })}
        </p>
      </section>

      <form
        action={updateTournament}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        {hidden}
        <h2 className="text-lg font-semibold">{t("details")}</h2>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{t("name")}</Label>
          <Input
            id="name"
            name="name"
            defaultValue={x.name}
            required
            maxLength={200}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="date">{t("date")}</Label>
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={x.event_date}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="venue">{t("venue")}</Label>
          <Input
            id="venue"
            name="venue"
            defaultValue={x.venue ?? ""}
            maxLength={200}
          />
        </div>
        <div>
          <Button type="submit">{t("save")}</Button>
        </div>
      </form>

      <form
        action={duplicateTournament}
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        {hidden}
        <h2 className="text-lg font-semibold">{t("duplicate")}</h2>
        <p className="text-sm text-muted-foreground">{t("duplicateHint")}</p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="dname">{t("name")}</Label>
          <Input
            id="dname"
            name="name"
            defaultValue={`${x.name} (${t("copy")})`}
            required
            maxLength={200}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="ddate">{t("date")}</Label>
          <Input
            id="ddate"
            name="date"
            type="date"
            defaultValue={x.event_date}
            required
          />
        </div>
        <input type="hidden" name="venue" value="" />
        <div>
          <Button type="submit" variant="outline">
            {t("duplicateButton")}
          </Button>
        </div>
      </form>

      {x.status === "draft" && (
        <form
          action={deleteTournament}
          className="flex flex-col gap-3 rounded-lg border border-destructive p-4"
        >
          {hidden}
          <h2 className="text-lg font-semibold">{t("delete")}</h2>
          {confirm("deleteConfirm")}
          <div>
            <Button type="submit" variant="destructive">
              {t("deleteButton")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
