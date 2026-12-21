import { describe, expect, it } from "vitest";
import { isLate, isTurnLate } from "./regions";

describe("regions (ADR 0050)", () => {
  it("refuses a region's result older than the one drawn, never the first or the same again", () => {
    expect(isLate(undefined, 3)).toBe(false);
    expect(isLate(3, 3)).toBe(false);
    expect(isLate(3, 4)).toBe(false);
    expect(isLate(4, 3)).toBe(true);
  });
  it("applies a turn's events in order, and only the turn being drawn", () => {
    const text = (turn_id: string, seq: number) => ({ type: "text" as const, delta: "a", turn_id, seq });
    expect(isTurnLate("turn_a", 1, text("turn_a", 2))).toBe(false);
    expect(isTurnLate("turn_a", 2, text("turn_a", 2))).toBe(true);
    expect(isTurnLate("turn_a", 1, text("turn_b", 2))).toBe(true);
    const start = { type: "start" as const, turn_id: "turn_c", engine: "scripted" as const, simulated: true, seq: 1 };
    expect(isTurnLate(undefined, 0, start)).toBe(false);
  });
});
