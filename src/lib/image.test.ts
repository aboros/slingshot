import { describe, expect, it } from "vitest";
import { fitWithin } from "./image";
import { COUNTRY_CODES, countryOptions, isCountryCode } from "./countries";

describe("fitWithin", () => {
  it("scales the longer side down to max", () => {
    expect(fitWithin(4000, 2000, 512)).toEqual({ width: 512, height: 256 });
    expect(fitWithin(1000, 3000, 600)).toEqual({ width: 200, height: 600 });
  });
  it("never upscales", () => {
    expect(fitWithin(100, 50, 512)).toEqual({ width: 100, height: 50 });
  });
});

describe("countries", () => {
  it("has unique two-letter codes and translated names", () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(COUNTRY_CODES.every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
    expect(isCountryCode("HU")).toBe(true);
    expect(isCountryCode("ZZ")).toBe(false);
    expect(countryOptions("hu").find((o) => o.code === "HU")!.name).toBe(
      "Magyarország",
    );
    expect(countryOptions("en").find((o) => o.code === "CZ")!.name).toMatch(
      /Czech/,
    );
  });
});
