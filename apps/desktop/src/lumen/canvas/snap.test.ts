import { describe, expect, it } from "vitest";
import { snapTo } from "./snap";

const box = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h });

describe("drawing into line", () => {
  it("takes the nearest edge or middle within reach, on each axis by itself", () => {
    const s = snapTo(box(4, 203), [box(0, 0), box(300, 200)], 6);
    expect(s.by).toEqual({ x: -4, y: -3 });
    expect(s.guides).toEqual([
      { axis: "x", at: 0, from: 0, to: 250 },
      { axis: "y", at: 200, from: 0, to: 400 },
    ]);
  });
  it("sees a middle in line with a middle", () => expect(snapTo(box(23, 100, 60), [box(0, 0)], 6).by.x).toBe(-3));
  it("leaves alone what is further than its reach", () => expect(snapTo(box(7, 107), [box(0, 0)], 6)).toEqual({ by: { x: 0, y: 0 }, guides: [] }));
  it("shows the line to the nearest of those that stand in one", () => {
    const [g] = snapTo(box(1, 400), [box(0, 0), box(0, 300)], 6).guides;
    expect(g).toMatchObject({ axis: "x", from: 300 });
  });
});
