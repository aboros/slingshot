/**
 * Name search for player lists (scoring, entries): case, accents and word
 * order do not matter, and every typed word must match the start of a word in
 * the name ("pet kov" finds "Kovács Péter").
 */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function matchesName(query: string, name: string): boolean {
  const words = normalizeName(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const parts = normalizeName(name).split(" ");
  return words.every((w) => parts.some((p) => p.startsWith(w)));
}
