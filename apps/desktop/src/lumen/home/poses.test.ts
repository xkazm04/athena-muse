// @vitest-environment node
import { describe, expect, it } from "vitest";
import { frameOf, poseFor, reliefFor } from "./poses";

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
  it.each(WINDOWS)("is above the line, under the bar and inside of a window of %i x %i, from every distance", (w, h) => {
    for (const kind of ["near", "day", "far"] as const) {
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

  it.each(WINDOWS)("does not run through the words in the bar, nor through the hours (%i x %i)", (w, h) => {
    const { bar } = frameOf(h);
    const day = poseFor("day", w, h);
    const far = poseFor("far", w, h);
    // so high she stands on the line, hair and all, when the line is one high
    const top = (p: typeof day) => p.ly - p.her.near! * p.ly;
    expect(top(far)).toBeGreaterThan(bar - 9);
    expect(top(day)).toBeGreaterThan(day.oval.y - day.oval.ry - 1);
    // and the hours have their room above the dial
    expect(day.oval.y - day.oval.ry - bar).toBeGreaterThan(24);
    expect(day.ly - day.oval.y - day.oval.ry).toBeGreaterThan(69);
  });

  it.each(WINDOWS)("is nearer in One thing than in Today, and nearer there than in Everything (%i x %i)", (w, h) => {
    const [near, day, far] = (["near", "day", "far"] as const).map((k) => poseFor(k, w, h).oval.ry);
    expect(near).toBeGreaterThan(day!);
    expect(day).toBeGreaterThan(far!);
  });

  it.each(WINDOWS)("leaves the picture beside her room between the bar and its words (%i x %i)", (w, h) => {
    const { rx, ry, rh } = reliefFor(w, h);
    const { oval, ly } = poseFor("near", w, h);
    expect(ry * h - (rh * h) / 2).toBeGreaterThan(frameOf(h).bar);
    expect(ry * h + (rh * h) / 2).toBeLessThan(ly - 130);
    expect(rh * h).toBeGreaterThan(150);
    // it stands beside her, not on her
    expect(rx * w - (rh * h * 1.65) / 2).toBeGreaterThan(oval.x + oval.rx * 0.6);
  });
});
