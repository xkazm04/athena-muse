import { describe, expect, it } from "vitest";
import { paletteAt, untilNextLight } from "./clock";

const HOUR = 3_600_000;
const at = (h: number, m = 0) => new Date(2026, 11, 27, h, m);

describe("the light of the hour", () => {
  it("changes three times a day, and waits exactly that long", () => {
    for (let h = 0; h < 24; h += 1) {
      const now = at(h, 20);
      const wait = untilNextLight(now);
      const before = new Date(now.getTime() + wait - 1);
      const then = new Date(now.getTime() + wait);
      expect(paletteAt(before)).toBe(paletteAt(now));
      expect(paletteAt(then)).not.toBe(paletteAt(now));
    }
  });

  it("goes over midnight to the next morning, and is never no time at all", () => {
    expect(untilNextLight(at(23))).toBe(8 * HOUR);
    expect(untilNextLight(at(7))).toBe(10 * HOUR);
    expect(untilNextLight(new Date(2026, 11, 27, 16, 59, 59, 999))).toBe(1000);
  });
});
