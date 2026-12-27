// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Detail, LEVELS, SOFT } from "./detail";

/** So many seconds of pictures that take `ms` each. */
function show(d: Detail, ms: number, seconds: number): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds; t += ms / 1000) if (d.seen(ms / 1000)) seen.push(d.level);
  return seen;
}

describe("how much is drawn", () => {
  it("stays whole on a machine that keeps up", () => {
    const d = new Detail();
    expect(show(d, 16.7, 60)).toEqual([]);
    expect(d.now).toEqual(LEVELS[0]);
  });

  it("goes down after one slow stretch, within a second of the start", () => {
    const d = new Detail();
    show(d, 34, 1);
    expect(d.level).toBe(1);
  });

  it("goes down two at once when it is very slow", () => {
    const d = new Detail();
    show(d, 60, 1);
    expect(d.level).toBe(2);
  });

  it("helps a machine on which every single picture takes as long as a hiccup", () => {
    const d = new Detail();
    show(d, 400, 4);
    expect(d.level).toBe(SOFT);
  });

  it("leaves everything as it is between slow and quick", () => {
    const d = new Detail(3);
    expect(show(d, 22, 60)).toEqual([]);
  });

  it("tries more only after several quick stretches", () => {
    const d = new Detail(2);
    expect(show(d, 16.7, 4)).toEqual([]);
    expect(show(d, 16.7, 6)).toEqual([1]);
  });

  it("does not go to and fro: what failed waits much longer the next time", () => {
    const d = new Detail(1);
    /** A machine that is quick enough for level 1 and too slow for level 0. */
    const live = (seconds: number) => {
      const turns: number[] = [];
      for (let t = 0; t < seconds; ) {
        const ms = d.level === 0 ? 32 : 16.7;
        if (d.seen(ms / 1000)) turns.push(t);
        t += ms / 1000;
      }
      return turns;
    };
    const turns = live(600);
    // up and down again, and each time the way up comes later
    const ups = turns.filter((_, i) => i % 2 === 0);
    expect(turns.length).toBeLessThanOrEqual(8);
    for (let i = 2; i < ups.length; i++) expect(ups[i]! - ups[i - 1]!).toBeGreaterThan(ups[i - 1]! - ups[i - 2]!);
  });

  it("does not take a hiccup for a slow machine", () => {
    const d = new Detail();
    for (let i = 0; i < 600; i++) d.seen(i % 10 === 0 ? 0.13 : 1 / 60);
    expect(d.level).toBe(0);
  });

  it("does not count the moment in which something was loaded, nor two of them", () => {
    const d = new Detail();
    show(d, 16.7, 0.4);
    d.seen(3);
    d.seen(0.6);
    show(d, 16.7, 1);
    expect(d.level).toBe(0);
  });

  it("forgets what it measured when something else begins", () => {
    const d = new Detail();
    show(d, 40, 0.7);
    d.forget();
    show(d, 16.7, 3);
    expect(d.level).toBe(0);
  });

  it("draws her every second time on a screen that shows twice as many pictures", () => {
    const d = new Detail();
    show(d, 8.3, 3);
    expect(d.level).toBe(0);
    expect(d.now.every).toBe(2);
  });

  it("knows an end: without a graphics card it begins there", () => {
    const d = new Detail(SOFT);
    expect(show(d, 80, 10)).toEqual([]);
    expect(d.now.every).toBe(3);
  });
});
