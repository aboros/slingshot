/**
 * Name search for player lists (scoring, entries): case, accents and word
 * order do not matter, and every typed word must appear somewhere in the name
 * ("ter kov" finds "Kovács Péter"). The database search (`search_players`,
 * `players.search_name`) follows the same rule; keep them in step.
 */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The typed words, normalised. Empty when there is nothing to search for. */
export function queryWords(query: string): string[] {
  return normalizeName(query).split(" ").filter(Boolean);
}

/**
 * Match against a name that went through `normalizeName` already. Lists that
 * are filtered on every keystroke normalise each name once and use this.
 */
export function matchesPrepared(words: string[], prepared: string): boolean {
  return words.every((w) => prepared.includes(w));
}

export function matchesName(query: string, name: string): boolean {
  return matchesPrepared(queryWords(query), normalizeName(name));
}
