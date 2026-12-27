// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Waking, type Wish } from "./waking";

const LYING: Wish = { show: 0.2, goal: 0.2, stir: 0, change: null, calm: false };
const HERE: Wish = { ...LYING, show: 1, goal: 1 };
const go = (w: Waking, wish: Wish, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.02) w.move(0.02, wish);
  return w.wake;
};

describe("waking up", () => {
  it("takes her own time, about three seconds", () => {
    const w = new Waking();
    w.begin();
    go(w, LYING, 0.2);
    // the stage gets there first, and she follows
    w.move(0.02, { ...HERE, show: 0.6 });
    expect(go(w, HERE, 1)).toBeLessThan(0.6);
    expect(go(w, HERE, 2)).toBe(1);
  });

  it("begins with a touch, as far as the touch goes", () => {
    const w = new Waking();
    w.begin();
    go(w, LYING, 0.2);
    expect(go(w, { ...LYING, stir: 0.3 }, 3)).toBeCloseTo(0.3);
    expect(go(w, LYING, 3)).toBe(0);
  });

  it("is there at once when the stage jumps", () => {
    const w = new Waking();
    w.begin();
    w.move(0.02, LYING);
    w.move(0.02, HERE);
    w.move(0.02, HERE);
    expect(w.wake).toBe(1);
  });

  it("goes on where another form of herself is", () => {
    const [night, day] = [new Waking(), new Waking()];
    night.begin();
    go(night, LYING, 0.2);
    go(night, { ...LYING, stir: 0.5 }, 3);
    day.begin(night);
    expect(day.wake).toBeCloseTo(0.5);
  });

  it("happens in one dark moment when little should move", () => {
    const w = new Waking();
    w.begin();
    const calm = { ...LYING, calm: true };
    go(w, calm, 0.2);
    const seen = new Set<number>();
    let darkest = 1;
    for (let t = 0; t < 1.5; t += 0.02) {
      w.move(0.02, { ...calm, show: 0.4, goal: 1 });
      seen.add(w.wake);
      darkest = Math.min(darkest, w.light);
    }
    expect([...seen]).toEqual([0, 1]);
    expect(darkest).toBeLessThan(0.1);
    expect(w.light).toBe(1);
  });
});
