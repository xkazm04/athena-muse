// Where her question and what an answer would bring stand: never on a card, a name or a line, on the four designs and in
// all three looks.

import { describe, expect, it } from "vitest";
import { grow, meet, mid } from "../../../canvas/camera";
import type { Box } from "../../../canvas/types";
import { measureAll } from "../../map/measure";
import { LOOKS } from "../../map/looks";
import { sceneOf } from "../../map/scene";
import { stand } from "../../map/stand";
import { DESIGNS, aLab, aPoint } from "../../map/testing/designs";
import { measureIn } from "../../text";
import { reachOf } from "../reach";
import { wouldOf } from "../would";
import { AIR, free, groundOf, isFree } from "./free";
import { becomes, cutTo, ghostsOf, keptAs } from "./ghosts";
import { linesOn, namesOn, rowsOf, wayTo } from "./lines";

const measure = measureIn("x");
const on = (b: Box, all: Iterable<Box>, but?: Box) => [...all].filter((o) => o !== but && meet(b, o));

describe("free ground", () => {
  const box = (x: number, y: number, w = 100, h = 100): Box => ({ x, y, w, h });
  it("is as near as there is room, with air around it", () => {
    const ground = groundOf([box(0, 0), box(200, 0)]);
    const at = free(ground, box(0, 0), { w: 80, h: 80 });
    expect(on(grow(at, AIR), [box(0, 0), box(200, 0)])).toEqual([]);
    expect(Math.min(Math.abs(at.y - 100), Math.abs(at.y + 80), Math.abs(at.x + 80))).toBeLessThanOrEqual(AIR + 20);
  });
  it("is not where a line runs", () => {
    const ground = groundOf([box(0, 0)], [[{ x: -400, y: 160 }, { x: 600, y: 160 }]]);
    expect(isFree(ground, box(0, 120))).toBe(false);
    expect(isFree(ground, box(0, 200))).toBe(true);
  });
  it("is there however full it is, and is none where it has to stand and there is no room", () => {
    const ground = groundOf([box(0, 0, 1000, 1000)]);
    expect(on(free(ground, box(500, 500), { w: 300, h: 200 }), [box(0, 0, 1000, 1000)])).toEqual([]);
    expect(free(ground, box(500, 500), { w: 300, h: 200 }, { within: box(0, 0, 1000, 1000) })).toBeNull();
  });
});

describe.each(LOOKS.map((l) => [l.id, l] as const))("%s: what an answer would do", (_id, look) => {
  it.each(Object.entries(DESIGNS))("on %s stands on free ground and moves nothing", (_name, lab) => {
    const reach = reachOf(lab);
    const scene = sceneOf(lab, reach);
    const at = stand(null, scene, measureAll(scene.things.values(), look.card, measure), look, new Map()).at;
    const [lines, names] = [linesOn(look, scene, at).flat(), namesOn(look, scene, at, 0.14)];
    expect(lines.length).toBeGreaterThan(20);
    for (const option of lab.asks.flatMap((a) => a.options)) {
      const would = wouldOf(lab, reach, option.changes);
      const ghosts = ghostsOf(lab, would, look, measure, at, scene);
      const comes = ghosts.cards.filter((c) => c.how !== "changed");
      expect(comes).toHaveLength(would.adds.length + would.moves.size);
      expect(ghosts.areas).toHaveLength(would.areas.length);
      for (const c of comes) {
        expect(on(c.box, at.boxes.values())).toEqual([]);
        expect(on(c.box, names)).toEqual([]);
        expect(on(c.box, comes.map((o) => o.box), c.box)).toEqual([]);
        expect(lines.filter((p) => meet(c.box, { ...p, w: 0, h: 0 }))).toEqual([]);
      }
      for (const c of ghosts.cards.filter((c) => c.how === "changed")) expect(c.box).toBe(at.boxes.get(c.id));
    }
  });
});

describe("what was a ghost", () => {
  const lab = aLab({ points: [aPoint("p1", "a")] });
  const reach = reachOf(lab);
  const scene = sceneOf(lab, reach);
  const look = LOOKS[0]!;
  const at = stand(null, scene, measureAll(scene.things.values(), look.card, measure), look, new Map()).at;
  const would = wouldOf(lab, reach, [
    { do: "area_add", id: "a_new", name: "Weather", about: "" },
    { do: "point_add", id: "x", area: "a_new", name: "Rain", text: "" },
    { do: "point_add", id: "y", area: "a", name: "Prices", text: "" },
  ]);
  const ghosts = ghostsOf(lab, would, look, measure, at, scene);
  it("gives its place to the real one, though that has another id", () => {
    const after = { ...lab, areas: [...lab.areas, { id: "a_new_2", name: "Weather", about: "", state: "kept" as const, hue: 90 }], points: [...lab.points, aPoint("x_2", "a_new_2", { name: "Rain" }), aPoint("y_2", "a", { name: "Prices" })] };
    const put = becomes(ghosts, after, ["a_new_2", "x_2", "y_2"]);
    expect([...put.keys()].sort()).toEqual(["a_new_2", "x_2", "y_2"]);
    const [y, x] = ["y", "x"].map((id) => ghosts.cards.find((c) => c.id === id)!.box);
    expect(put.get("y_2")).toEqual({ ...y, area: "a" });
    expect(put.get("x_2")).toEqual({ ...x, area: "a_new_2" });
    expect(put.get("a_new_2")!.head).toEqual(ghosts.areas[0]!.place.head);
    // the middle of it lies on that side of the middle to which its things go
    const place = ghosts.areas[0]!.place;
    if (place.side) expect(Math.sign(mid(place.box).x - mid(at.heart).x)).toBe(place.side);
  });
  it("is kept beside what the person moved: an area they carried takes the new card along", () => {
    const y = { x: 100, y: 40, w: 10, h: 10, area: "a" };
    const settled = new Map([["a", { x: 0, y: 0, w: 500, h: 500, head: { x: 5, y: 5 } }]]);
    expect(keptAs(new Map([["y", y]]), settled, new Map([["a", { x: 35, y: 5 }]])).get("y")).toEqual({ ...y, x: 70 });
  });
  it("puts nothing for what the round did not bring", () => expect(becomes(ghosts, lab, []).size).toBe(0));
});

it("a text that has no room ends in a sign", () => {
  expect(cutTo("One two three four five six", 1, 8, 400, measure)).toMatch(/^One two…$|^One two three…$/);
  expect(cutTo("One two", 1, 8, 400, measure)).toBe("One two");
});

it("a path of a look is read as places", () => {
  expect(rowsOf("M0 0H10V5Q10 8 12 8Z").flat()).toContainEqual({ x: 10, y: 5 });
  expect(rowsOf("M0 0L5 5M9 9L1 1")).toHaveLength(2);
});

it("a way runs over no name", () => {
  const [a, b, name] = [{ x: 0, y: 0, w: 50, h: 50 }, { x: 900, y: 0, w: 50, h: 50 }, { x: 300, y: -400, w: 100, h: 900 }];
  const rows = wayTo(a, b, [name]);
  expect(rows.length).toBeGreaterThan(1);
  for (const p of rows.flat()) expect(meet({ ...p, w: 0, h: 0 }, name)).toBe(false);
});
