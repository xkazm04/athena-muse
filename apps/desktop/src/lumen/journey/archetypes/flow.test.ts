import { describe, expect, it } from "vitest";
import { tileRows } from "./Flow";

describe("the flow's workspace rows", () => {
  it("in the narrow wing never go under a tile's name: the wing scrolls instead (1280 x 720, the parity walk)", () => {
    // before: rows of minmax(0, 1fr), so five tiles in three rows were cut to 12 px slivers under the sources
    expect(tileRows(3, true)).toBe("repeat(3, minmax(min-content, 1fr))");
    expect(tileRows(1, true)).toBe("minmax(min-content, min(100%, 230px))");
  });

  it("opened whole share the height as before, a tile's drawing giving way first", () => {
    expect(tileRows(3, false)).toBe("repeat(3, minmax(0, 1fr))");
    expect(tileRows(1, false)).toBe("minmax(0, min(100%, 230px))");
  });
});
