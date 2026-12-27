// @vitest-environment node
import { describe, expect, it } from "vitest";
import { lineClock } from "./clock";

/** A sound card and a page whose times the test moves. */
function times() {
  const t = { card: 5, page: 1000 };
  return { t, card: { get currentTime() { return t.card; } }, page: () => t.page, go: (ms: number, card = true) => ((t.page += ms), card && (t.card += ms / 1000)) };
}

describe("the clock of a line", () => {
  it("counts from the moment the line begins, by the sound card", () => {
    const { card, page, go } = times();
    const clock = lineClock(card, 30, page);
    expect(clock.at()).toBeCloseTo(-30);
    go(530);
    expect(clock.at()).toBeCloseTo(500);
    expect(clock.silent).toBe(false);
  });

  it("goes by the page where there is no sound card", () => {
    const { page, go } = times();
    const clock = lineClock(null, 100, page);
    go(400);
    expect(clock.at()).toBe(300);
    expect(clock.silent).toBe(true);
  });

  it("waits through a hiccup of the sound card", () => {
    const { card, page, go } = times();
    const clock = lineClock(card, 0, page);
    go(200);
    clock.at();
    go(400, false);
    expect(clock.at()).toBeCloseTo(200);
    expect(clock.silent).toBe(false);
    go(100);
    expect(clock.at()).toBeCloseTo(300);
  });

  it("goes on from the same place when the sound card has stopped for good", () => {
    const { card, page, go, t } = times();
    const clock = lineClock(card, 0, page);
    go(200);
    clock.at();
    go(600, false);
    expect(clock.at()).toBeCloseTo(200);
    expect(clock.silent).toBe(true);
    go(250, false);
    expect(clock.at()).toBeCloseTo(450);
    t.card += 60; // the sound card is back: the line does not jump
    expect(clock.at()).toBeCloseTo(450);
  });
});
