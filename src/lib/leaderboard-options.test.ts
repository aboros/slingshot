import { describe, expect, it } from "vitest";
import { parseOptions, toQuery } from "./leaderboard-options";

describe("leaderboard options", () => {
  it("has live, per-category defaults", () => {
    expect(parseOptions(new URLSearchParams())).toEqual({
      view: "tables",
      afterRound: null,
      cats: [],
      minRounds: 0,
      wsa: false,
      display: false,
    });
  });

  it("round-trips through the URL", () => {
    const o = {
      view: "combined" as const,
      afterRound: 3,
      cats: ["a", "b"],
      minRounds: 2,
      wsa: true,
      display: true,
    };
    expect(parseOptions(new URLSearchParams(toQuery(o)))).toEqual(o);
  });

  it("ignores invalid values", () => {
    const o = parseOptions(
      new URLSearchParams("mode=after&round=x&minRounds=-2&view=zzz"),
    );
    expect(o.afterRound).toBeNull();
    expect(o.minRounds).toBe(0);
    expect(o.view).toBe("tables");
  });

  it("omits defaults from the query", () => {
    expect(toQuery(parseOptions(new URLSearchParams()))).toBe("");
  });
});
