import { describe, expect, it } from "vitest";
import { reachOf } from "../views/reach";
import { sceneOf } from "./scene";
import { DESIGNS, aLab, aPoint, anyLab, chance } from "./testing/designs";
import type { Lab } from "../../../lib/contract";

const on = (point: string, to: string) => ({ point, on: to, why: "" });
const sceneFrom = (lab: Lab) => sceneOf(lab, reachOf(lab));

describe("what the map shows of a design", () => {
  it.each([...Object.entries(DESIGNS), ...Array.from({ length: 80 }, (_, i) => [`by chance ${i}`, anyLab(chance(i + 1))] as const)])("%s: has every decision once and every tie once, and no ring", (_name, lab) => {
    const scene = sceneFrom(lab);
    const here = lab.points.filter((p) => p.state !== "out").map((p) => p.id);
    const shown = scene.areas.flatMap((a) => a.things);
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.filter((id) => scene.things.get(id)!.kind === "point").sort()).toEqual(here.sort());
    expect(new Set(scene.ties.map((t) => t.id)).size).toBe(scene.ties.length);
    for (const t of scene.things.values()) {
      const seen = new Set<string>();
      for (let up: string | null = t.id; up; up = scene.things.get(up)!.under) {
        expect(seen.has(up)).toBe(false);
        seen.add(up);
      }
      expect(t.depth).toBe(seen.size - 1);
      // it hangs under something it rests on, in its own area
      if (t.under) {
        expect(scene.things.get(t.under)!.area).toBe(t.area);
        expect(scene.ties.some((x) => x.from === t.id && x.to === t.under && x.branch && !x.cross)).toBe(true);
      }
    }
    expect(scene.ties.filter((t) => t.branch)).toHaveLength([...scene.things.values()].filter((t) => t.under).length);
  });

  it("cuts a ring where it comes back to itself", () => {
    const scene = sceneFrom(aLab({ points: ["x", "y", "z"].map((id) => aPoint(id, "a")), links: [on("x", "y"), on("y", "z"), on("z", "x")] }));
    expect([...scene.things.values()].filter((t) => !t.under)).toHaveLength(1);
    expect(scene.areas[0]!.things).toHaveLength(3);
  });

  it("hangs a decision under the heaviest it rests on in its area, and only ties it across", () => {
    const scene = sceneFrom(
      aLab({ points: [aPoint("light", "a"), aPoint("heavy", "a"), aPoint("far", "b"), aPoint("one", "a"), aPoint("two", "a")], links: [on("one", "light"), on("one", "heavy"), on("one", "far"), on("two", "heavy")] }),
    );
    expect(scene.things.get("one")).toMatchObject({ under: "heavy", depth: 1 });
    expect(scene.hangs.get("a")).toEqual(["heavy", "light"]);
    expect(scene.ties.find((t) => t.to === "far")).toMatchObject({ cross: true, branch: false });
    expect(scene.ties.find((t) => t.to === "light")).toMatchObject({ cross: false, branch: false });
  });

  it("leaves out what was taken out, and keeps an idea that belongs to no area", () => {
    const scene = sceneFrom(
      aLab({ points: [aPoint("x", "a"), aPoint("gone", "a", { state: "out" })], links: [on("x", "gone")], ideas: [{ id: "i", name: "An idea", text: "", state: "open", changes: [], touches: [] }] }),
    );
    expect([...scene.things.keys()].sort()).toEqual(["i", "x"]);
    expect(scene.things.get("i")).toMatchObject({ area: null, under: null });
    expect(scene.ties).toEqual([]);
    const left = aLab({ points: [aPoint("x", "a"), aPoint("y", "b")] });
    left.areas[1]!.state = "out";
    expect([...sceneFrom(left).things.keys()]).toEqual(["x"]);
  });
});
