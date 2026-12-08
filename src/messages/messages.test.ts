import { describe, expect, it } from "vitest";
import cs from "./cs.json";
import en from "./en.json";
import hu from "./hu.json";
import ro from "./ro.json";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null
      ? keys(v, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

const reference = keys(en).sort();

describe("locale files", () => {
  it.each([
    ["hu", hu],
    ["ro", ro],
    ["cs", cs],
  ])("%s has exactly the same keys as en", (_name, messages) => {
    expect(keys(messages).sort()).toEqual(reference);
  });

  it("has no empty strings", () => {
    for (const m of [en, hu, ro, cs]) {
      const empty = keys(m).filter((k) => {
        const v = k.split(".").reduce<unknown>(
          (o, p) => (o as Record<string, unknown>)[p],
          m,
        );
        return v === "";
      });
      expect(empty).toEqual([]);
    }
  });
});
