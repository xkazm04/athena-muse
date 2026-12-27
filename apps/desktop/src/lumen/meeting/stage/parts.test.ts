// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Parts, PARTS } from "./parts";

const go = (p: Parts, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) p.move(1 / 60);
  return p.now;
};

describe("the parts of her that are decided", () => {
  it("fill up one by one, each where it was asked to", () => {
    const p = new Parts(false);
    p.set("mind", true);
    const now = go(p, 0.4);
    expect(now.mind).toBeGreaterThan(0.4);
    expect(now.mind).toBeLessThan(1);
    expect(now.voice).toBe(0);
    p.set("voice", true, true);
    expect(p.now.voice).toBe(1);
  });

  it("are reached by the line from below, and left from above", () => {
    const p = new Parts(false);
    p.rise(true);
    const up = { ...go(p, 1) };
    expect(up.tone).toBeGreaterThan(up.voice);
    expect(up.voice).toBeGreaterThan(up.mind);
    expect(Object.values(go(p, 5)).every((v) => v > 0.99)).toBe(true);
    p.rise(false);
    const down = { ...go(p, 0.7) };
    expect(down.mind).toBeLessThan(0.8);
    expect(down.tone).toBeGreaterThan(0.99);
    expect(Object.values(go(p, 5)).every((v) => v < 0.01)).toBe(true);
  });

  it("keep what they were given by hand while the line passes", () => {
    const p = new Parts(false);
    p.rise(true);
    p.set("eyes", false);
    const now = go(p, 6);
    expect(now.eyes).toBe(0);
    expect(PARTS.filter((k) => now[k] > 0.99)).toHaveLength(PARTS.length - 1);
  });
});
