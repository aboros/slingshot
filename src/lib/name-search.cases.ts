/**
 * Search cases shared by src/lib/name-search.test.ts (TypeScript matching) and
 * tests/rls/player-search.test.ts (the database `search_players`): both must
 * give the same answer for every row. Not a test file itself, so importing it
 * registers no tests.
 */
export const SEARCH_CASES: { name: string; query: string; found: boolean }[] = [
  // Hungarian: family name first in the record, either order typed.
  { name: "Csöngető Csaba", query: "Csaba Csöngető", found: true },
  { name: "Csöngető Csaba", query: "Csöngető Csaba", found: true },
  { name: "Csöngető Csaba", query: "csongeto", found: true },
  { name: "Csöngető Csaba", query: "CSONGETO CSABA", found: true },
  { name: "Csöngető Csaba", query: "ngető", found: true },
  { name: "Kovács Péter", query: "peter kovacs", found: true },
  { name: "Őri Ödön", query: "ori odon", found: true },
  { name: "Csöngető Csaba", query: "Csaba Nagy", found: false },
  // Romanian: comma-below and cedilla variants, diacritics in the record.
  { name: "Țurcanu Ștefan", query: "stefan turcanu", found: true },
  { name: "Țurcanu Ștefan", query: "ŞTEFAN ŢURCANU", found: true },
  { name: "Mărgărit Rǎzvan", query: "margarit", found: true },
  { name: "Țurcanu Ștefan", query: "stefan popescu", found: false },
  // Czech: háček, kroužek, long vowels.
  { name: "Dvořák Řehoř", query: "rehor dvorak", found: true },
  { name: "Dvořák Řehoř", query: "ŘEHOŘ", found: true },
  { name: "Šťastná Růžena", query: "ruzena stastna", found: true },
  { name: "Šťastná Růžena", query: "tastn", found: true },
  { name: "Dvořák Řehoř", query: "dvorak karel", found: false },
  // Punctuation and spacing.
  { name: "O'Brien Liam", query: "o brien", found: true },
  { name: "Popescu-Radu Ion", query: "  radu   popescu ", found: true },
  // Nothing typed matches everyone.
  { name: "Anyone", query: "", found: true },
  { name: "Anyone", query: "   ", found: true },
];
