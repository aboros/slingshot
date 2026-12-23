"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import type { RoundCell, RoundTable } from "@/rules";
import type { EntryInfo } from "./statistics";
import { useSize } from "./use-size";

// The rank, shooter and total columns stay put while the rounds scroll.
const rankCol = "sticky left-0 z-10 w-9 min-w-9 max-w-9 pl-3 text-left";
const nameCol =
  "sticky left-9 z-10 w-28 min-w-28 border-r pr-1 text-left md:w-56";
const totalCol = "sticky right-0 z-10 w-16 min-w-16 border-l text-center";
const cellBorder = "border-b";

export function RoundTableView({
  table,
  info,
  combined,
}: {
  table: RoundTable;
  info: ReadonlyMap<string, EntryInfo>;
  combined: boolean;
}) {
  const t = useTranslations("Statistics");
  const scroller = useRef<HTMLDivElement>(null);
  const { overflowing } = useSize(scroller);
  const kinds = new Set(table.rows.flatMap((r) => r.cells.map((c) => c.kind)));
  const shootoff = table.rows.some((r) => r.shootoffPoints > 0);

  return (
    <div className="flex flex-col">
      <div
        ref={scroller}
        className="relative overflow-x-auto lg:border-t"
        tabIndex={overflowing ? 0 : undefined}
        role="region"
        aria-label={t("tabRounds")}
      >
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr className="h-12 text-label">
              <th
                className={cn(rankCol, cellBorder, "bg-surface font-semibold")}
              >
                <span className="text-muted-foreground">#</span>
              </th>
              <th
                className={cn(nameCol, cellBorder, "bg-surface font-semibold")}
              >
                <span className="text-muted-foreground">{t("shooter")}</span>
              </th>
              {table.columns.map((c) => (
                <th
                  key={c.number}
                  className={cn(cellBorder, "w-12 min-w-12 bg-surface")}
                >
                  <span className="block font-bold">
                    {t("roundShort", { n: c.number })}
                  </span>
                  {c.multiplier !== null && (
                    <span className="block text-[12px] leading-4 font-normal text-muted-foreground">
                      ×{c.multiplier}
                    </span>
                  )}
                </th>
              ))}
              <th className={cn(totalCol, cellBorder, "bg-surface font-bold")}>
                {t("total")}
              </th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => {
              const e = info.get(r.entryId)!;
              return (
                <tr key={r.entryId} data-entry={r.entryId} className="h-15">
                  <td
                    className={cn(
                      rankCol,
                      cellBorder,
                      "bg-background font-mono text-body font-bold",
                      r.rank === 1 && "text-brand",
                    )}
                  >
                    {r.rank ?? "–"}
                  </td>
                  <th
                    scope="row"
                    className={cn(
                      nameCol,
                      cellBorder,
                      "bg-background text-label font-semibold",
                    )}
                  >
                    {e.isChild ? (
                      e.name
                    ) : (
                      <Link href={`/players/${e.playerId}`}>{e.name}</Link>
                    )}
                    {combined && (
                      <span className="block text-[11px] leading-4 font-normal text-muted-foreground">
                        {e.category}
                      </span>
                    )}
                  </th>
                  {r.cells.map((cell, i) => (
                    <td key={i} className={cn(cellBorder, "px-0.5")}>
                      <Cell cell={cell} combined={combined} />
                    </td>
                  ))}
                  <td
                    className={cn(totalCol, cellBorder, "bg-background py-1")}
                  >
                    <span className="block font-mono text-[18px] leading-6 font-bold">
                      {r.points}
                    </span>
                    <span className="block text-[11px] leading-3.5 text-muted-foreground">
                      {r.hits}/{r.shots}
                    </span>
                    {r.shootoffPoints > 0 && (
                      <span className="block text-[11px] leading-3.5 text-muted-foreground">
                        {t("shootoffExtra", { points: r.shootoffPoints })}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 px-4 py-4 text-label text-muted-foreground">
        <li>★ {combined ? t("bestField") : t("best")}</li>
        {combined && <li>☆ {t("bestCategory")}</li>}
        {kinds.has("forfeit") && (
          <li>
            {t("forfeitMark")} {t("forfeited")}
          </li>
        )}
        {kinds.has("pending") && <li>· {t("notShot")}</li>}
        {kinds.has("none") && <li>– {t("noRound")}</li>}
        {shootoff && <li>{t("shootoffLegend")}</li>}
        {overflowing && <li className="basis-full">{t("swipeHint")}</li>}
      </ul>
    </div>
  );
}

const box =
  "mx-auto flex h-11.5 w-11 flex-col items-center justify-center rounded-sm";

function Cell({ cell, combined }: { cell: RoundCell; combined: boolean }) {
  const t = useTranslations("Statistics");
  if (cell.kind === "forfeit")
    return (
      <div className={cn(box, "bg-warn-soft font-bold text-warn-text")}>
        <span aria-hidden="true">{t("forfeitMark")}</span>
        <span className="sr-only">{t("forfeited")}</span>
      </div>
    );
  if (cell.kind !== "shot")
    return (
      <div className={cn(box, "text-muted-foreground")}>
        <span aria-hidden="true">{cell.kind === "pending" ? "·" : "–"}</span>
        <span className="sr-only">
          {cell.kind === "pending" ? t("notShot") : t("noRound")}
        </span>
      </div>
    );
  const field = cell.best === "field";
  return (
    <div
      data-best={cell.best ?? undefined}
      className={cn(
        box,
        field && "bg-brand text-on-brand",
        cell.best === "category" && "border-2 border-brand",
      )}
    >
      <span
        className={cn(
          "font-mono text-body font-bold",
          cell.points === 0 && "text-muted-foreground",
        )}
      >
        {cell.points}
      </span>
      <span
        className={cn(
          "text-[11px] leading-3.5 whitespace-nowrap",
          !field && "text-muted-foreground",
        )}
      >
        {cell.best && <span aria-hidden="true">{field ? "★ " : "☆ "}</span>}
        {cell.hits}/{cell.shots}
      </span>
      {cell.best && (
        <span className="sr-only">
          {field ? (combined ? t("bestField") : t("best")) : t("bestCategory")}
        </span>
      )}
    </div>
  );
}
