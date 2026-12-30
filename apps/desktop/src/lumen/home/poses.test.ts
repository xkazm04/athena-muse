// @vitest-environment node
import { describe, expect, it } from "vitest";
import { frameOf, poseFor, WORDS_AT } from "./poses";

const WINDOWS = [
  [1280, 720],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [1280, 1400],
] as const;

describe("where she stands at home", () => {
  it.each(WINDOWS)("is above the line, under the bar and inside of a window of %i x %i, near and from afar", (w, h) => {
    for (const kind of ["near", "far"] as const) {
      const { oval, ly, line } = poseFor(kind, w, h);
      const { bar, dock } = frameOf(h);
      expect(oval.y + oval.ry, kind).toBeLessThan(ly);
      if (kind !== "near") expect(oval.y - oval.ry, kind).toBeGreaterThan(bar - 1);
      expect(oval.x - oval.rx, kind).toBeGreaterThan(0);
      expect(oval.x + oval.rx, kind).toBeLessThan(w);
      expect(ly, kind).toBeLessThan(h - dock);
      expect(Math.abs(ly / h - line), kind).toBeLessThan(0.002);
    }
  });

  it.each(WINDOWS)("does not run through the words in the bar from afar (%i x %i)", (w, h) => {
    const far = poseFor("far", w, h);
    // so high she stands on the line, hair and all, when the line is one high
    expect(far.ly - far.her.near! * far.ly).toBeGreaterThan(frameOf(h).bar - 9);
  });

  it.each(WINDOWS)("is nearer at home than on the pages beside it, and leaves the words their room (%i x %i)", (w, h) => {
    const [near, far] = (["near", "far"] as const).map((k) => poseFor(k, w, h).oval);
    expect(near!.ry).toBeGreaterThan(far!.ry);
    // the words are half as wide as the window, around their middle
    expect(near!.x + near!.rx * 0.6).toBeLessThan(w * (WORDS_AT - 0.25) + 1);
  });
});
