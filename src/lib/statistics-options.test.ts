import { describe, expect, it } from "vitest";
import { parseStatOptions, toStatQuery } from "./statistics-options";

describe("statistics options", () => {
  it("round-trips through the query string and omits defaults", () => {
    expect(toStatQuery({ tab: "rounds", view: "" })).toBe("");
    for (const o of [
      { tab: "progression", view: "combined" },
      { tab: "rounds", view: "abc" },
    ] as const)
      expect(parseStatOptions(new URLSearchParams(toStatQuery(o)))).toEqual(o);
  });

  it("ignores unknown values", () => {
    expect(parseStatOptions(new URLSearchParams("tab=x&view=y"))).toEqual({
      tab: "rounds",
      view: "",
    });
  });
});
