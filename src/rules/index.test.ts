import { describe, expect, it } from "vitest";
import { shotPoints } from "./index";

describe("shotPoints", () => {
  it("multiplies target points by the round multiplier for a hit", () => {
    expect(shotPoints(true, 15, 2)).toBe(30);
  });
  it("scores nothing for a miss", () => {
    expect(shotPoints(false, 15, 3)).toBe(0);
  });
});
