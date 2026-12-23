import { describe, expect, it } from "vitest";
import { parseOptions, toQuery } from "./leaderboard-options";

const parse = (q: string) => parseOptions(new URLSearchParams(q));

describe("leaderboard options", () => {
  it("has live, combined defaults", () => {
    expect(parse("")).toEqual({
      tab: "combined",
      afterRound: null,
      cats: [],
      minRounds: 0,
      wsa: false,
      display: false,
    });
  });

  it.each(["combined", "categories", "a"])(
    "round-trips the %s tab through the URL",
    (tab) => {
      for (const cats of [[], ["b"], ["a", "b"]]) {
        const o = {
          tab,
          afterRound: 3,
          cats,
          minRounds: 2,
          wsa: true,
          display: true,
        };
        expect(parse(toQuery(o))).toEqual(o);
      }
    },
  );

  it("opens old links on the matching tab", () => {
    expect(parse("view=combined").tab).toBe("combined");
    expect(parse("cats=a")).toMatchObject({ tab: "a", cats: [] });
    expect(parse("cats=a,b")).toMatchObject({
      tab: "combined",
      cats: ["a", "b"],
    });
    expect(parse("view=combined&cats=a")).toMatchObject({
      tab: "combined",
      cats: ["a"],
    });
  });

  it("ignores invalid values", () => {
    const o = parse("mode=after&round=x&minRounds=-2&view=zzz");
    expect(o.afterRound).toBeNull();
    expect(o.minRounds).toBe(0);
    expect(o.tab).toBe("combined");
  });

  it("omits defaults from the query", () => {
    expect(toQuery(parse(""))).toBe("");
  });
});
