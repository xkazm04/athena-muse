// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { POINTS, TautString } from "./string";

const PICTURE = 1 / 60;
const MIDDLE = 640;

function make(pluck = vi.fn()) {
  const s = new TautString(pluck);
  s.size(1280, 720);
  const go = (seconds: number, dt = PICTURE) => {
    for (let t = 0; t < seconds; t += dt) s.move(dt);
  };
  const farthest = () => Math.max(...s.offset.map(Math.abs));
  return { s, go, farthest, pluck };
}

describe("the string", () => {
  it("swings when it is struck, and comes to rest again", () => {
    const { s, go, farthest } = make();
    expect(s.resting).toBe(true);
    s.hit(MIDDLE, 20);
    go(0.05);
    expect(farthest()).toBeGreaterThan(3);
    expect(s.resting).toBe(false);
    go(9);
    expect(s.resting).toBe(true);
  });

  it("holds its two ends whatever happens", () => {
    const { s, go } = make();
    s.hit(4, 80, 40);
    go(0.4);
    expect([s.offset[0], s.offset[POINTS - 1]]).toEqual([0, 0]);
  });

  it("swings the same on a machine that shows ten pictures a second", () => {
    const [quick, slow] = [make(), make()];
    for (const one of [quick, slow]) one.s.hit(MIDDLE, 40, 20);
    for (let i = 0; i < 18; i++) quick.s.move(PICTURE);
    for (let i = 0; i < 3; i++) slow.s.move(0.1);
    expect(quick.farthest()).toBeGreaterThan(5);
    expect(slow.farthest() / quick.farthest()).toBeCloseTo(1, 0);
    slow.go(9, 0.1);
    expect(slow.farthest()).toBeLessThan(1);
  });

  it("hangs on the pointer that crosses it, and is plucked when it slips off", () => {
    const { s, go, pluck } = make();
    s.pointer(300, -20, false);
    s.pointer(310, 12, false);
    go(0.2);
    expect(s.at(Math.round(s.indexAt(310)))).toBeGreaterThan(6);
    expect(pluck).not.toHaveBeenCalled();
    s.pointer(312, 34, false);
    expect(pluck).toHaveBeenCalledExactlyOnceWith(312 / 1280, 1);
  });

  it("lets itself be pulled further with the button down", () => {
    const { s, pluck } = make();
    s.pointer(300, -5, true);
    s.pointer(300, 50, true);
    expect(pluck).not.toHaveBeenCalled();
    s.pointer(300, 70, true);
    expect(pluck).toHaveBeenCalledOnce();
  });

  it("is not caught by a pointer that comes back somewhere else", () => {
    const { s, go, pluck } = make();
    s.pointer(100, -200, false);
    s.pointer(900, 20, false);
    go(0.2);
    s.pointer(900, 80, false);
    expect(s.resting).toBe(true);
    expect(pluck).not.toHaveBeenCalled();
  });

  it("bends over what hangs under it, and lets go where it stood", () => {
    const { s, go } = make();
    const at = Math.round(s.indexAt(MIDDLE));
    s.bump("card", MIDDLE, 120, -18);
    go(1);
    expect(s.at(at)).toBeCloseTo(-18, 0);
    expect(s.at(5)).toBeCloseTo(0, 3);
    s.bump("card", 0, 1, 0);
    go(0.05);
    expect(s.at(at)).toBeLessThan(-5);
    go(1);
    expect(s.at(at)).toBeCloseTo(0, 1);
  });
});
