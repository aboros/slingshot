import { describe, expect, it } from "vitest";
import {
  convertLegacy,
  type LegacyPlayers,
  type LegacyTournament,
} from "./convert.ts";

const players: LegacyPlayers = {
  players: [
    { id: 1, name: "Adult One", cat: "B", flag: "HU" },
    { id: 2, name: "Adult Two", cat: "B", flag: "?" },
    { id: 3, name: "Child Three", cat: "C", flag: "RO" },
  ],
};
const base = (): LegacyTournament => ({
  name: "T",
  date: "2026-01-01",
  venue: " ",
  cfg: {
    roster: [
      { id: 10, name: "a", cat: "B", pid: 1 },
      { id: 11, name: "b", cat: "B", pid: 2 },
      { id: 12, name: "c", cat: "C", pid: 3 },
    ],
    pts: { "5": 10, "6": 8 },
    rc: { B: 2, C: 1 },
    periods: 1,
    rmul: [1, 2],
    wsa: [false, true],
    lineups: {
      "10": [
        [5, 6],
        [5, 6],
      ],
      "11": [
        [5, 6],
        [5, 6],
      ],
      "12": [
        [5, 6],
        [5, 6],
      ],
    },
    res: { "10": ["HM", "H"], "11": ["MM", ""], "12": ["HH"] },
  },
});
const run = (t: LegacyTournament, childNames = {}) =>
  convertLegacy({
    players,
    tournament: t,
    legacyKey: "k",
    ownerId: "o",
    childNames,
  });

describe("convertLegacy", () => {
  it("maps categories, rounds, shots, countries and WSA", () => {
    const { payload, report } = run(base());
    expect(report.errors).toEqual([]);
    const men = payload!.categories.find((c) => c.kind === "men")!;
    expect(men.rounds).toEqual([
      { n: 1, line: [5, 6], multiplier: 1, is_wsa: false },
      { n: 2, line: [5, 6], multiplier: 2, is_wsa: true },
    ]);
    expect(men.entries[0].shots).toEqual([
      { round: 1, position: 1, hit: true },
      { round: 1, position: 2, hit: false },
      { round: 2, position: 1, hit: true },
    ]);
    expect(
      payload!.players.find((p) => p.legacy_id === "2")!.country,
    ).toBeNull();
    expect(payload!.venue).toBeNull();
  });

  it("never publishes a child's name: placeholder unless mapped", () => {
    const a = run(base());
    expect(a.payload!.players.find((p) => p.legacy_id === "3")).toMatchObject({
      display_name: "Kid 3",
      is_child: true,
    });
    expect(a.report.placeholderChildren).toEqual(["3"]);
    const b = run(base(), { "3": "Public Name" });
    expect(
      b.payload!.players.find((p) => p.legacy_id === "3")!.display_name,
    ).toBe("Public Name");
    expect(b.report.placeholderChildren).toEqual([]);
    expect(JSON.stringify(a.payload)).not.toContain("Child Three");
  });

  it("stops and reports when target lines differ within a category round", () => {
    const t = base();
    t.cfg.lineups["11"] = [
      [5, 6],
      [6, 5],
    ];
    const { payload, report } = run(t);
    expect(payload).toBeNull();
    expect(report.errors.join()).toMatch(
      /Category B round 2.*different target lines/,
    );
  });

  it("stops on periods != 1, bad characters, overlong results and missing pid", () => {
    const t = base();
    t.cfg.periods = 2;
    t.cfg.res["10"] = ["HX", "HHH"];
    t.cfg.roster[1].pid = undefined;
    const { payload, report } = run(t);
    expect(payload).toBeNull();
    const e = report.errors.join("\n");
    expect(e).toMatch(/periods/);
    expect(e).toMatch(/unexpected characters/);
    expect(e).toMatch(/3 shots but the line has 2/);
    expect(e).toMatch(/no matching player/);
  });

  it("drops the WSA flag on Kids rounds with a warning", () => {
    const t = base();
    t.cfg.rc.C = 2;
    t.cfg.res["12"] = ["HH", "H"];
    const { payload, report } = run(t);
    expect(
      payload!.categories.find((c) => c.kind === "kids")!.rounds[1].is_wsa,
    ).toBe(false);
    expect(report.warnings).toHaveLength(1);
  });

  it("converts shoot-off records keyed by legacy id", () => {
    const t = base();
    t.cfg.so = [
      {
        ids: [10, 11],
        base: { "10": 10, "11": 0 },
        rounds: [{ "10": "HH", "11": "HM" }],
      },
    ];
    const { payload } = run(t);
    expect(
      payload!.categories.find((c) => c.kind === "men")!.shootoffs,
    ).toEqual([
      {
        entries: ["1", "2"],
        base: { "1": 10, "2": 0 },
        rounds: [{ "1": "HH", "2": "HM" }],
      },
    ]);
  });
});
