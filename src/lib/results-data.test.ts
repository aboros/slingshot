import { describe, expect, it } from "vitest";
import { podium } from "./results-data";

describe("podium", () => {
  const row = (id: string, rank: number | null, shots = 3) => ({
    id,
    rank,
    shots,
  });
  it("takes ranks 1 to 3 and keeps ties on a shared rank", () => {
    const rows = [
      row("a", 1),
      row("b", 2),
      row("c", 2),
      row("d", 4),
      row("e", 5),
    ];
    expect(podium(rows).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("skips unranked entries and entries without shots", () => {
    expect(
      podium([row("a", null, 0), row("b", 1, 0), row("c", 1)]).map((r) => r.id),
    ).toEqual(["c"]);
  });
});
