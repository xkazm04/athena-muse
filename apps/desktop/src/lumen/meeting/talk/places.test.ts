// The free corner beside the labels: a small picture stands there only where it has room, and never on a label.
import { describe, expect, it } from "vitest";
import { OVAL, unitOf } from "../stage/camera";
import { padOf } from "../stage/labels";
import { ASPECT } from "../stage/reliefs";
import { cornerOf } from "./places";

const WINDOWS = [
  [1280, 720, 0.92],
  [1366, 768, 0.972],
  [1440, 900, 1.139],
  [1920, 1080, 1.367],
  [2560, 1440, 1.7],
] as const;

describe("the corner", () => {
  it.each(WINDOWS)("has room for a picture beside every label at %d by %d", (w, h, z) => {
    for (const [place, zoom] of [["ask", 52.5], ["plate", 44]] as const) {
      const c = cornerOf(w, h, z, place);
      const label = w / 2 + OVAL.rx * unitOf(zoom, w, h) + padOf(w);
      const half = (c.high * ASPECT) / 2;
      expect(c.high).toBeGreaterThan(72);
      expect(c.x - half).toBeGreaterThan(label);
      expect(c.x + half).toBeLessThan(w);
      // under the strip at the top, and well above the line
      expect(c.top).toBeGreaterThan(48 * z);
      expect(c.top + c.high).toBeLessThan(h * 0.36);
    }
  });

  it("has only words where a picture would be too small, and nothing where there is no room at all", () => {
    expect(cornerOf(1000, 800, 0.92)).toMatchObject({ high: 0 });
    expect(cornerOf(1000, 800, 0.92).wide).toBeGreaterThan(0);
    expect(cornerOf(760, 1100, 0.92).wide).toBe(0);
  });
});
