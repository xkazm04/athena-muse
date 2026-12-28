// The emblem is the project's own: always the same for one, another for the next, and it has a petal for every step.
import { describe, expect, it } from "vitest";
import type { ReadingStep } from "../../../lib/contract";
import { kindOf, petals, petalsOf, pointOf, RING, wideAt } from "./flower";

const road = (...states: ReadingStep["state"][]): ReadingStep[] => states.map((state, i) => ({ text: `${i}`, state }));
const IDS = Array.from({ length: 40 }, (_, i) => `spc_${i * 7919}`);

describe("a project's flower", () => {
  it("is always the same one, and forty projects have forty", () => {
    expect(kindOf("spc_a")).toEqual(kindOf("spc_a"));
    expect(new Set(IDS.map((id) => JSON.stringify(kindOf(id)))).size).toBe(40);
  });

  it("has a petal for each step, longest where it is done and shortest where it opens now", () => {
    const outer = petals({ ...kindOf("a"), rows: 0 }, road("done", "done", "now", "ahead"));
    expect(outer.map((p) => p.state).sort()).toEqual(["ahead", "done", "done", "now"]);
    const long = (state: string) => outer.find((p) => p.state === state)!.long;
    expect(long("done")).toBeGreaterThan(long("ahead"));
    expect(long("ahead")).toBeGreaterThan(long("now"));
  });

  it("is a bud where nobody knows a road", () => {
    expect(petals(kindOf("a"), [])).toHaveLength(3);
  });

  it("shows of a long road the steps nearest to now", () => {
    const steps = road(...Array.from({ length: 14 }, (_, i) => (i < 9 ? "done" : i === 9 ? "now" : "ahead") as ReadingStep["state"]));
    const shown = petalsOf(steps);
    expect(shown).toHaveLength(9);
    expect(shown.some((s) => s.state === "now")).toBe(true);
    expect(petalsOf(road("done", "now"))).toHaveLength(2);
  });

  it("stays inside the ring of its steps", () => {
    for (const id of IDS) {
      const kind = kindOf(id);
      for (const p of petals(kind, road("done", "done", "now", "ahead", "ahead")))
        for (const side of [-1, 0, 1]) for (let k = 0; k <= 1; k += 0.1) expect(Math.hypot(...pointOf(p, kind, k, side))).toBeLessThan(RING);
    }
  });

  it("closes at the foot and at the tip of a petal", () => {
    const kind = kindOf("a");
    expect([wideAt(0, kind), wideAt(1, kind)]).toEqual([0, 0]);
    expect(wideAt(kind.widest, kind)).toBeCloseTo(1);
  });
});
