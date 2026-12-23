import { describe, expect, it } from "vitest";
import { progression, roundTable, type StatisticsCategory } from "./statistics";
import type { RoundDef } from "./types";

const points = { 8: 2, 7: 4 };
const round = (number: number, multiplier: 1 | 2 | 3 = 1): RoundDef => ({
  number,
  targetLine: [8, 7],
  multiplier,
  isWsa: false,
});

/** `results[i]` is round i+1: "HM" style, "F" forfeited, "" not shot. */
const entry = (entryId: string, results: string[], name = entryId) => ({
  entryId,
  name,
  forfeits: results.flatMap((r, i) =>
    r === "F" ? [{ entryId, round: i + 1 }] : [],
  ),
  shots: results.flatMap((r, i) =>
    r === "F"
      ? []
      : [...r].map((c, p) => ({
          entryId,
          round: i + 1,
          position: p + 1,
          hit: c === "H",
        })),
  ),
});

const category = (
  categoryId: string,
  rounds: number,
  entries: StatisticsCategory["entries"],
  shootoffs: StatisticsCategory["shootoffs"] = [],
): StatisticsCategory => ({
  categoryId,
  rounds: Array.from({ length: rounds }, (_, i) => round(i + 1)),
  points,
  entries,
  shootoffs,
});

const ids = (rows: readonly { entryId: string }[]) =>
  rows.map((r) => r.entryId);

describe("roundTable", () => {
  it("tells apart shot, forfeited, not yet shot and missing rounds", () => {
    const t = roundTable([
      category("men", 3, [entry("a", ["HM", "F"])]),
      category("kids", 1, [entry("k", ["MM"])]),
    ]);
    expect(t.columns.map((c) => c.number)).toEqual([1, 2, 3]);
    expect(t.rows[0].cells.map((c) => c.kind)).toEqual([
      "shot",
      "forfeit",
      "pending",
    ]);
    expect(t.rows[1].cells.map((c) => c.kind)).toEqual([
      "shot",
      "none",
      "none",
    ]);
    expect(t.rows[0].cells[0]).toMatchObject({ points: 2, hits: 1, shots: 2 });
  });

  it("marks ties as best, never a zero, field before category", () => {
    const t = roundTable([
      category("men", 2, [
        entry("a", ["HH", "MM"]),
        entry("b", ["HH", "MM"]),
        entry("c", ["HM", "MM"]),
      ]),
      category("kids", 2, [entry("k", ["MH", "MM"])]),
    ]);
    const best = (id: string) =>
      t.rows
        .find((r) => r.entryId === id)!
        .cells.map((c) => (c.kind === "shot" ? c.best : undefined));
    expect(best("a")).toEqual(["field", null]);
    expect(best("b")).toEqual(["field", null]);
    expect(best("c")).toEqual([null, null]);
    expect(best("k")).toEqual(["category", null]);
  });

  it("shows no multiplier where categories disagree", () => {
    const t = roundTable([
      category("men", 1, []),
      { ...category("kids", 1, []), rounds: [round(1, 2)] },
    ]);
    expect(t.columns).toEqual([{ number: 1, multiplier: null }]);
  });

  it("shares the rank of a tie and orders it by hits, then name", () => {
    const t = roundTable([
      category("men", 1, [
        entry("x", ["MH"], "Zed"),
        entry("y", ["MH"], "Amy"),
        entry("n", []),
      ]),
    ]);
    expect(ids(t.rows)).toEqual(["y", "x", "n"]);
    expect(t.rows.map((r) => r.rank)).toEqual([1, 1, null]);
  });
});

describe("progression", () => {
  const places = (p: ReturnType<typeof progression>, id: string) =>
    p.lines.find((l) => l.entryId === id)!.placings.map((x) => x?.position);

  it("ranks in a column only those who finished the round", () => {
    const p = progression([
      category("men", 3, [
        entry("a", ["HM", "HH"]),
        entry("b", ["HH", "H"]),
        entry("c", ["MM", "MM"]),
      ]),
    ]);
    expect(places(p, "a")).toEqual([2, 1, undefined]);
    expect(places(p, "b")).toEqual([1, undefined, undefined]);
    expect(places(p, "c")).toEqual([3, 2, undefined]);
    expect(p.shootoff).toBe(false);
  });

  it("keeps a category with fewer rounds in, with its total", () => {
    const p = progression([
      category("men", 2, [entry("a", ["MH", "HH"]), entry("b", ["MM", "MM"])]),
      category("kids", 1, [entry("k", ["HH"])]),
    ]);
    expect(places(p, "k")).toEqual([1, 2]);
    expect(p.lines.find((l) => l.entryId === "k")!.placings[1]!.carried).toBe(
      true,
    );
  });

  it("stops where only carried totals are left", () => {
    const p = progression([
      category("men", 2, [entry("a", ["MH"])]),
      category("kids", 1, [entry("k", ["HH"])]),
    ]);
    expect(places(p, "k")).toEqual([1, undefined]);
  });

  it("adds a shoot-off column that ends on the official result", () => {
    const shot = (entryId: string, position: number, hit: boolean) => ({
      entryId,
      round: 1,
      position,
      hit,
    });
    const p = progression([
      category(
        "men",
        1,
        [entry("a", ["HM"]), entry("b", ["HM"])],
        [
          {
            id: "s",
            entryIds: ["a", "b"],
            baseTotals: { a: 2, b: 2 },
            shots: [
              shot("a", 1, false),
              shot("a", 2, false),
              shot("b", 1, true),
              shot("b", 2, false),
            ],
          },
        ],
      ),
    ]);
    expect(p.shootoff).toBe(true);
    expect(places(p, "a")).toEqual([1, 2]);
    expect(places(p, "b")).toEqual([2, 1]);
    expect(p.lines.map((l) => l.placings[0]!.rank)).toEqual([1, 1]);
    expect(p.lines.map((l) => l.placings[1]!.rank)).toEqual([2, 1]);
  });
});
