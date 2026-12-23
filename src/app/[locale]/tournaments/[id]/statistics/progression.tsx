"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { Progression, RoundTableRow } from "@/rules";
import type { EntryInfo } from "./statistics";
import { useSize } from "./use-size";

/** The highlighted entries; each keeps its place, and with it colour and shape. */
export type Slots = (string | null)[];

const SLOTS = 5;
const STYLES = [
  "text-brand",
  "text-hit",
  "text-miss",
  "text-warn",
  "text-foreground",
] as const;

/** One marker shape per slot, so lines do not differ by colour alone. */
function Marker({ slot, x, y }: { slot: number; x: number; y: number }) {
  if (slot === 0) return <circle cx={x} cy={y} r={5} fill="currentColor" />;
  if (slot === 1)
    return (
      <rect x={x - 4.5} y={y - 4.5} width={9} height={9} fill="currentColor" />
    );
  if (slot === 2)
    return (
      <path
        d={`M${x} ${y - 6}L${x + 6} ${y + 4.5}H${x - 6}Z`}
        fill="currentColor"
      />
    );
  if (slot === 3)
    return (
      <path
        d={`M${x} ${y - 6.5}L${x + 6.5} ${y}L${x} ${y + 6.5}L${x - 6.5} ${y}Z`}
        fill="currentColor"
      />
    );
  return (
    <circle
      cx={x}
      cy={y}
      r={4}
      className="fill-background"
      stroke="currentColor"
      strokeWidth={3}
    />
  );
}

const AXIS = 34;
const PAD = 17;
const TOP = 14;
const BOTTOM = 40;
const MIN_COLUMN = 34;

export function ProgressionChart({
  progression,
  rows,
  info,
  combined,
  finished,
  picked,
  onPick,
}: {
  progression: Progression;
  /** The entries in their current order: the list to pick from. */
  rows: readonly RoundTableRow[];
  info: ReadonlyMap<string, EntryInfo>;
  combined: boolean;
  finished: boolean;
  picked: Slots | null;
  onPick: (slots: Slots) => void;
}) {
  const t = useTranslations("Statistics");
  const scroller = useRef<HTMLDivElement>(null);
  const size = useSize(scroller);

  // Until someone taps, the top five follow the live standings.
  const slots: Slots =
    picked ??
    Array.from({ length: SLOTS }, (_, i) =>
      rows[i] && rows[i].rank !== null ? rows[i].entryId : null,
    );
  const count = slots.filter(Boolean).length;
  const slotOf = (id: string) => slots.indexOf(id);
  const toggle = (id: string) => {
    const at = slotOf(id);
    const free = at >= 0 ? at : slots.indexOf(null);
    if (free < 0) return;
    const next = [...slots];
    next[free] = at >= 0 ? null : id;
    onPick(next);
  };

  const columns = progression.rounds + (progression.shootoff ? 1 : 0);
  const places = Math.max(1, progression.lines.length);
  const rowHeight =
    places > 1 ? Math.min(28, Math.max(4, 560 / (places - 1))) : 28;
  const height = TOP + rowHeight * (places - 1) + BOTTOM;
  const width = Math.max(
    size.width || 356,
    2 * PAD + (columns - 1) * MIN_COLUMN,
  );
  const gap = columns > 1 ? (width - 2 * PAD) / (columns - 1) : 0;
  const x = (column: number) => PAD + column * gap;
  const y = (position: number) => TOP + (position - 1) * rowHeight;

  // Label every place while there is room, else every 5th, 10th, ...
  const step =
    rowHeight >= 20 ? 1 : [5, 10, 20, 50].find((s) => s * rowHeight >= 20)!;
  const ticks = [1];
  for (let p = step === 1 ? 2 : step; p < places; p += step)
    if ((places - p) * rowHeight >= 14) ticks.push(p);
  if (places > 1) ticks.push(places);

  const columnLabel = (i: number) =>
    i < progression.rounds
      ? t("roundShort", { n: i + 1 })
      : t(gap >= 90 ? "shootoff" : "shootoffShort");

  // Highlighted lines are drawn last, on top.
  const lines = [...progression.lines].sort(
    (a, b) => slotOf(a.entryId) - slotOf(b.entryId),
  );

  const path = (points: (readonly [number, number])[]) =>
    points.map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join("");

  return (
    <div className="flex flex-col lg:flex-row lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-1 border-t pt-2 lg:border-t-0">
        <svg
          width={AXIS}
          height={height}
          aria-hidden="true"
          className="shrink-0 fill-muted-foreground font-mono text-[12px]"
        >
          {ticks.map((p) => (
            <text key={p} x={AXIS - 10} y={y(p) + 4} textAnchor="end">
              {p}
            </text>
          ))}
        </svg>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto">
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={t("chartLabel")}
            data-testid="progression-chart"
            className="block"
          >
            {progression.shootoff && (
              <rect
                x={x(columns - 1) - PAD}
                y={0}
                width={2 * PAD}
                height={height - BOTTOM + 16}
                className="fill-surface"
              />
            )}
            {ticks.map((p) => (
              <line
                key={p}
                x1={0}
                x2={width}
                y1={y(p)}
                y2={y(p)}
                className="stroke-border"
                strokeDasharray="2 6"
              />
            ))}
            {lines.map((line) => {
              const slot = slotOf(line.entryId);
              const points = line.placings.flatMap((p, i) =>
                p ? [{ ...p, i, at: [x(i), y(p.position)] as const }] : [],
              );
              // Solid while the entry shoots, dashed once it has no rounds left.
              const solid = points.filter((p) => !p.carried);
              const carried = points.slice(Math.max(0, solid.length - 1));
              const name = info.get(line.entryId)!.name;
              return (
                <g
                  key={line.entryId}
                  data-line={line.entryId}
                  data-selected={slot >= 0 || undefined}
                  className={slot >= 0 ? STYLES[slot] : "text-border"}
                >
                  <g
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={slot >= 0 ? 2.5 : 1.25}
                    strokeLinejoin="round"
                  >
                    <path d={path(solid.map((p) => p.at))} />
                    {carried.length > 1 && (
                      <path
                        d={path(carried.map((p) => p.at))}
                        strokeDasharray="3 5"
                      />
                    )}
                  </g>
                  {slot >= 0 &&
                    solid.map((p) => (
                      <g key={p.i}>
                        <title>
                          {t("place", {
                            name,
                            rank: p.rank,
                            column: columnLabel(p.i),
                          })}
                        </title>
                        <Marker slot={slot} x={p.at[0]} y={p.at[1]} />
                      </g>
                    ))}
                  {slot < 0 && points.length === 1 && (
                    <circle
                      cx={points[0]!.at[0]}
                      cy={points[0]!.at[1]}
                      r={2}
                      fill="currentColor"
                    />
                  )}
                  {/* A wider invisible line to tap; the list is the keyboard way. */}
                  <path
                    d={path(points.map((p) => p.at))}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                    className="cursor-pointer"
                    onClick={() => toggle(line.entryId)}
                  />
                </g>
              );
            })}
            {Array.from({ length: columns }, (_, i) => (
              <text
                key={i}
                x={x(i)}
                y={height - 8}
                textAnchor="middle"
                className="fill-foreground font-mono text-[12px] font-bold"
              >
                {columnLabel(i)}
              </text>
            ))}
          </svg>
        </div>
      </div>
      <div className="flex flex-col lg:w-72 lg:shrink-0">
        <div className="flex justify-between gap-3 border-y bg-surface px-4 py-3 text-label">
          <h2 className="font-semibold">
            {finished ? t("shootersFinal") : t("shootersNow")}
          </h2>
          <span className="text-muted-foreground" role="status">
            {t("selected", { n: count, max: SLOTS })}
          </span>
        </div>
        {count === SLOTS && rows.length > SLOTS && (
          <p className="border-b px-4 py-2 text-label text-muted-foreground">
            {t("full")}
          </p>
        )}
        <ul
          className="flex flex-col lg:max-h-(--list-height) lg:overflow-y-auto"
          // Beside the chart on large screens: as tall as it, with a minimum.
          style={
            {
              "--list-height": `${Math.max(height, 480)}px`,
            } as React.CSSProperties
          }
        >
          {rows.map((r) => {
            const e = info.get(r.entryId)!;
            const slot = slotOf(r.entryId);
            const line = progression.lines.find((l) => l.entryId === r.entryId);
            const done = combined && line?.placings.some((p) => p?.carried);
            const meta = [
              combined ? e.category : null,
              done ? t("finishedAfter", { n: e.totalRounds }) : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={r.entryId} className="border-b">
                <button
                  type="button"
                  aria-pressed={slot >= 0}
                  aria-disabled={slot < 0 && count === SLOTS}
                  onClick={() => toggle(r.entryId)}
                  className="flex min-h-touch w-full items-center gap-3 px-4 py-1 text-left"
                >
                  <span
                    className={cn(
                      "w-6 shrink-0 font-mono text-body font-bold",
                      slot < 0 && "text-muted-foreground",
                    )}
                  >
                    {r.rank ?? "–"}
                  </span>
                  <svg
                    width={20}
                    height={20}
                    aria-hidden="true"
                    className={cn(
                      "shrink-0",
                      slot >= 0 ? STYLES[slot] : "text-border",
                    )}
                  >
                    {slot >= 0 ? (
                      <Marker slot={slot} x={10} y={10} />
                    ) : (
                      <circle
                        cx={10}
                        cy={10}
                        r={4}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                      />
                    )}
                  </svg>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span
                      className={cn("text-body", slot >= 0 && "font-semibold")}
                    >
                      {e.name}
                    </span>
                    {meta && (
                      <span className="text-[12px] leading-4 text-muted-foreground">
                        {meta}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
