import { describe, expect, it } from "vitest";
import { matchesName, normalizeName } from "./name-search";

describe("matchesName", () => {
  it("ignores case, accents and word order", () => {
    expect(matchesName("peter kovacs", "Kovács Péter")).toBe(true);
    expect(matchesName("KOVACS PETER", "Kovács Péter")).toBe(true);
    expect(matchesName("dvorak", "Marek Dvořák")).toBe(true);
    expect(matchesName("țóth", "Toth Gábor")).toBe(true);
  });
  it("matches word starts, not the middle of a word", () => {
    expect(matchesName("pet kov", "Kovács Péter")).toBe(true);
    expect(matchesName("ter", "Kovács Péter")).toBe(false);
  });
  it("needs every word to match", () => {
    expect(matchesName("peter nagy", "Kovács Péter")).toBe(false);
  });
  it("matches everything for an empty query", () => {
    expect(matchesName("", "Anyone")).toBe(true);
    expect(matchesName("   ", "Anyone")).toBe(true);
  });
  it("treats punctuation as a separator", () => {
    expect(matchesName("o brien", "O'Brien Liam")).toBe(true);
    expect(normalizeName("  Ion  Popescu-Radu ")).toBe("ion popescu radu");
  });
});
