// @vitest-environment node
import { describe, expect, it } from "vitest";
import { viewOf } from "./camera";
import { lyingOf, lyingThrough, nearUnder, PLACE_OF } from "./places";

const view = viewOf({ eyeX: 0.5, eyeY: 0.4, zoom: 40, hx: 0 }, 1280, 800);

describe("a form that stands on the line", () => {
  const row = PLACE_OF.flock.line!.night;

  it("stands on it whatever her size is, and grows and shrinks from there", () => {
    const [ox, oy, k] = lyingOf(PLACE_OF.flock, view, 0, 0, 500, row);
    const [nx, ny, near] = lyingOf(PLACE_OF.flock, view, 0, 0, 500, row, 0.6);
    expect(near).toBeCloseTo(k * 0.6);
    for (const [y, size] of [[oy, k], [ny, near]] as const) expect(y + row * size).toBeCloseTo(500);
    // her middle stays above the same place
    const middle = PLACE_OF.flock.middle[0] - 6;
    expect(nx + middle * near).toBeCloseTo(ox + middle * k);
  });

  it("begins under what lies over the window's edge, in every window and wherever the line is", () => {
    const { top } = PLACE_OF.flock.line!;
    for (const [bar, height] of [[58, 720], [58, 800], [64, 900], [64, 1080], [0, 800]] as const)
      for (const share of [0.58, 0.6, 0.655]) {
        const string = share * height;
        const [, y, k] = lyingOf(PLACE_OF.flock, viewOf({ eyeX: 0.5, eyeY: 0.25, zoom: 57.5, hx: 0 }, height * 1.6, height), 0, 0, string, row, nearUnder(bar, string));
        expect(y + top * k).toBeCloseTo(bar);
        expect(y + row * k).toBeCloseTo(string);
      }
    // a line above it leaves her as she is
    expect(nearUnder(64, 40)).toBe(1);
  });

  it("is the only one who does: the others are as near as the camera is", () => {
    expect(lyingOf(PLACE_OF.breath, view, 0, 0, 500, 0, 0.6)).toEqual(lyingOf(PLACE_OF.breath, view, 0, 0, 500, 0, 1));
  });
});

describe("a small round window", () => {
  it("shows her own cut for small sizes in its middle, and all of it", () => {
    const sign = [980, 344, 150] as const;
    for (const [width, height] of [[72, 84], [84, 72], [200, 200]] as const) {
      const [x, y, k] = lyingThrough(sign, { ...view, width, height }, 0);
      expect([x + sign[0] * k, y + sign[1] * k]).toEqual([expect.closeTo(width / 2), expect.closeTo(height / 2)]);
      expect(sign[2] * k * 2).toBeLessThanOrEqual(Math.min(width, height) + 0.01);
      expect(sign[2] * k * 2).toBeGreaterThan(Math.min(width, height) * 0.8);
    }
  });

  it("lets her breathe by less than one of its pixels", () => {
    const at = (breath: number) => lyingThrough([980, 344, 150], { ...view, width: 72, height: 84 }, breath)[1];
    expect(Math.abs(at(1) - at(-1))).toBeGreaterThan(0);
    expect(Math.abs(at(1) - at(-1))).toBeLessThan(1);
  });
});
