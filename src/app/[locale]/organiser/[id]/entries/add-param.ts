/** `?add=player`; the old `user` and `guest` values (links, history) open the same sheet. */
export const isAddParam = (v: string | null) =>
  v === "player" || v === "user" || v === "guest";
