// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Rest } from "./rest";

const rest = () => new Rest({ stays: 4, gesture: 2, between: [35, 70] });
/** So many seconds of pictures. Answers how fast her time goes at the end. */
function go(r: Rest, seconds: number, busy = false): number {
  let pace = 1;
  for (let i = 0; i < Math.round(seconds * 30); i++) pace = r.move(1 / 30, busy);
  return pace;
}

describe("when she moves", () => {
  it("is while somebody was just there; then her time slows down until it stands", () => {
    const r = rest();
    expect(go(r, 3.9)).toBe(1);
    const slower = go(r, 0.6);
    expect(slower).toBeGreaterThan(0.1);
    expect(slower).toBeLessThan(0.6);
    expect(r.stands).toBe(false);
    expect(go(r, 1.6)).toBe(0);
    expect(r.stands).toBe(true);
  });

  it("is as long as she has something to do", () => {
    const r = rest();
    expect(go(r, 90, true)).toBe(1);
    expect(r.stands).toBe(false);
    go(r, 3);
    expect(r.stands).toBe(true);
  });

  it("is again as soon as somebody comes, and not at full speed at once", () => {
    const r = rest();
    go(r, 7);
    r.wake();
    expect(r.stands).toBe(false);
    const first = r.move(1 / 30, false);
    expect(first).toBeGreaterThan(0.03);
    expect(first).toBeLessThan(0.2);
    expect(go(r, 0.4)).toBe(1);
  });

  it("is never cut short by somebody who wants less of her", () => {
    const r = rest();
    r.wake(10);
    r.wake(1);
    expect(go(r, 9.5)).toBe(1);
  });

  it("is now and then by herself: a small movement, after a pause that is never twice the same", () => {
    const r = rest();
    expect([0, 0.5, 1].map((chance) => r.pause(chance))).toEqual([35, 52.5, 70]);
    go(r, 7);
    r.stir();
    expect(go(r, 1.9)).toBe(1);
    go(r, 2.2);
    expect(r.stands).toBe(true);
  });
});
