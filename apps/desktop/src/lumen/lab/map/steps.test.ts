import { describe, expect, it } from "vitest";
import { reachOf } from "../views/reach";
import { plain } from "./looks/plain";
import { measureAll } from "./measure";
import { sceneOf } from "./scene";
import { nearestOn, tiedTo, type Side } from "./steps";
import { DESIGNS, aLab, aPoint } from "./testing/designs";
import type { Box } from "../../canvas/types";

const box = (x: number, y: number, w = 100, h = 50): Box => ({ x, y, w, h });

describe("the next thing on a side", () => {
  it("is the one straight ahead before a nearer one aside, and none where nothing is", () => {
    const stops = new Map([["ahead", box(260, 10)], ["aside", box(130, 160)], ["under", box(0, 80)]]);
    expect(nearestOn(box(0, 0), "right", stops)).toBe("ahead");
    expect(nearestOn(box(0, 0), "down", stops)).toBe("under");
    expect(nearestOn(box(0, 0), "left", stops)).toBeNull();
    expect(nearestOn(box(0, 0), "up", stops)).toBeNull();
  });

  it.each(Object.entries(DESIGNS))("leads to everything in %s: no card and no area is out of the keyboard's reach", (_n, lab) => {
    const scene = sceneOf(lab, reachOf(lab));
    const at = plain.arrange(scene, measureAll(scene.things.values(), plain.card, (t) => t.length / 2));
    const stops = new Map<string, Box>([...at.boxes, ...scene.areas.map((a) => [a.id, { ...at.areas.get(a.id)!.head, w: 300, h: 60 }] as const).map(([id, b]) => [id, { ...b, y: b.y - 60 }] as const)]);
    const seen = new Set([[...stops.keys()][0]!]);
    for (const id of seen) for (const side of ["left", "right", "up", "down"] as Side[]) {
      const to = nearestOn(stops.get(id)!, side, stops, id);
      if (to) seen.add(to);
    }
    expect([...stops.keys()].filter((id) => !seen.has(id))).toEqual([]);
  });
});

it("follows the ties: up to what it hangs under first, down to the heaviest that rests on it", () => {
  const on = (point: string, to: string) => ({ point, on: to, why: "" });
  const lab = aLab({ points: [aPoint("far", "b"), aPoint("x", "a"), aPoint("y", "a"), aPoint("z", "a"), aPoint("w", "a")], links: [on("y", "far"), on("y", "x"), on("z", "x"), on("w", "z"), on("x", "x")] });
  const reach = reachOf(lab);
  const scene = sceneOf(lab, reach);
  expect(tiedTo("y", "up", scene, reach)).toEqual(["x", "far"]);
  expect(tiedTo("x", "down", scene, reach)).toEqual(["z", "y"]);
  expect(tiedTo("x", "up", scene, reach)).toEqual([]);
});
