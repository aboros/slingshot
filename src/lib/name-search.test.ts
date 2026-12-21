import { describe, expect, it } from "vitest";
import {
  matchesName,
  matchesPrepared,
  normalizeName,
  queryWords,
} from "./name-search";
import { SEARCH_CASES } from "./name-search.cases";

describe("matchesName", () => {
  it("ignores case, accents and word order", () => {
    expect(matchesName("peter kovacs", "Kovács Péter")).toBe(true);
    expect(matchesName("KOVACS PETER", "Kovács Péter")).toBe(true);
    expect(matchesName("dvorak", "Marek Dvořák")).toBe(true);
    expect(matchesName("țóth", "Toth Gábor")).toBe(true);
  });
  it("matches a word anywhere in the name, not only at its start", () => {
    expect(matchesName("pet kov", "Kovács Péter")).toBe(true);
    expect(matchesName("ter", "Kovács Péter")).toBe(true);
    expect(matchesName("zzz", "Kovács Péter")).toBe(false);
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

describe("search cases (shared with the database test)", () => {
  for (const c of SEARCH_CASES) {
    it(`${JSON.stringify(c.query)} ${c.found ? "finds" : "misses"} ${c.name}`, () => {
      expect(matchesName(c.query, c.name)).toBe(c.found);
    });
  }
});

describe("prepared names", () => {
  it("give the same answer as matchesName", () => {
    for (const c of SEARCH_CASES) {
      expect(matchesPrepared(queryWords(c.query), normalizeName(c.name))).toBe(
        matchesName(c.query, c.name),
      );
    }
  });
  it("stay fast on a big list", () => {
    const names = Array.from(
      { length: 20_000 },
      (_, i) => `Családnév${i} Keresztnév${i % 97} Ő`,
    ).map(normalizeName);
    const words = queryWords("keresztnev5 csaladnev1");
    const start = performance.now();
    let n = 0;
    for (const key of names) if (matchesPrepared(words, key)) n++;
    expect(n).toBeGreaterThan(0);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
