// All roads are one picture however many there are, and what waits speaks first.
import { describe, expect, it } from "vitest";
import type { ReadingStep, SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";
import { at, NOW } from "../../home/testing/homes";
import { nearestTo, towards } from "./marks";
import { type Group, itemOf } from "./model";
import { farOf, stepsAt, strandOf, waysOf } from "./paths";

const road = (done: number, all: number): ReadingStep[] => Array.from({ length: all }, (_, i) => ({ text: `Step ${i}`, state: i < done ? "done" : i === done ? "now" : "ahead" }));
const project = (id: string, done: number, all: number, more: Partial<SpaceSummary> = {}) =>
  itemOf(aProject({ id, name: `Project ${id}`, used: at(9, 60), updated: at(9, 60), reading: { category: "x", category_by: "athena", stand: "It goes.", steps: road(done, all), steps_by: "athena", goals: false, at: at(9), by: "scripted", stale: false } as SpaceSummary["reading"], ...more }), NOW);
const pending = { total: 1, cards: 1, drafts: 0, unknown: 0, overdue: 0, days: 0, routines: 0 };
const life = (kinds: number, each: number, waits: number): Group[] =>
  Array.from({ length: kinds }, (_, k) => ({ name: `Kind ${k}`, waits: waits, items: Array.from({ length: each }, (_, i) => project(`${k}-${i}`, i % 4, 4 + (i % 3), i < waits ? { pending } : {})) }));

describe("the roads", () => {
  it.each([[1, 1], [4, 5], [13, 4], [13, 10], [20, 8]])("of %i kinds with %i projects each are all on the field, in order and apart", (kinds, each) => {
    for (const [w, h] of [[1280, 420], [1440, 590], [1920, 770]] as const) {
      const all = waysOf(life(kinds, each, 1), w, h, 60);
      expect(all.ways.flatMap((x) => x.strands)).toHaveLength(kinds * each);
      let last = -1;
      for (const way of all.ways) {
        expect(way.from).toBeGreaterThan(last);
        last = way.to;
        for (const [i, s] of way.strands.entries()) {
          expect(s.x).toBeGreaterThanOrEqual(all.begin);
          expect(s.x).toBeLessThanOrEqual(all.end);
          if (i) expect(s.y).toBeGreaterThan(way.strands[i - 1]!.y);
        }
      }
      expect(last).toBeLessThanOrEqual(h + 1);
    }
  });

  it("say everything of a few, and with many only the names of what waits; with too many of these one for each kind", () => {
    const says = (kinds: number, each: number, waits: number, h: number) => waysOf(life(kinds, each, waits), 1440, h, 60).ways.map((w) => w.strands.map((s) => s.says).sort().reverse());
    expect(says(2, 2, 1, 590)).toEqual([[2, 2], [2, 2]]);
    expect(says(12, 4, 1, 590)[0]).toEqual([1, 0, 0, 0]);
    expect(says(12, 5, 4, 420)[0]).toEqual([1, 0, 0, 0, 0]);
  });

  it("name what is looked for, and nobody else", () => {
    const all = waysOf(life(4, 3, 1), 1440, 590, 60, new Set(["2-2"]));
    expect(all.ways.flatMap((w) => w.strands).filter((s) => s.says).map((s) => s.item.id)).toEqual(["2-2"]);
  });

  it("stand as far as their steps are done, and what is over has arrived", () => {
    expect(farOf(project("a", 0, 4))).toBeLessThan(farOf(project("b", 3, 4))!);
    expect(farOf(project("c", 0, 0))).toBeNull();
    const over = project("z", 4, 4, { phase: "closed" });
    const all = waysOf([{ name: "x", waits: 0, items: [project("a", 1, 4), over] }], 1440, 590, 60);
    expect(all.ways[0]!.strands).toHaveLength(1);
    expect(all.ways[0]!.ended[0]!.x).toBeGreaterThan(all.meets);
    expect(stepsAt(over, all)).toHaveLength(4);
  });

  it("promise nothing where no road is seen", () => {
    const all = waysOf([{ name: "x", waits: 0, items: [project("a", 0, 0)] }], 1440, 590, 60);
    expect(strandOf(all.ways[0]!.strands[0]!, all.ways[0]!.mid, all, (x) => x).ahead).toBe("");
  });
});

describe("the hand and the arrows", () => {
  const marks = [{ id: "a", x: 0, y: 0 }, { id: "b", x: 100, y: 4 }, { id: "c", x: 40, y: 90 }, { id: "d", x: 10, y: 30 }];
  it("mean the nearest mark, and none that is too far", () => {
    expect(nearestTo(marks, 92, 8, 24)?.id).toBe("b");
    expect(nearestTo(marks, 60, 40, 24)).toBeUndefined();
  });
  it("go to the nearest one in their direction", () => {
    expect(towards(marks, marks[0]!, "ArrowRight")?.id).toBe("b");
    expect(towards(marks, marks[0]!, "ArrowDown")?.id).toBe("d");
    expect(towards(marks, marks[0]!, "ArrowUp")).toBeUndefined();
    expect(towards(marks, marks[1]!, "ArrowLeft")?.id).toBe("a");
  });
});
