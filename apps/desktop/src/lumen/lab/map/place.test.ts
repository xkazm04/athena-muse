import { describe, expect, it } from "vitest";
import { apart, meet } from "../../canvas/camera";
import { reachOf } from "../views/reach";
import { plain } from "./looks/plain";
import { measureAll } from "./measure";
import { carriedTo, placed, seated, withHanging } from "./place";
import { sceneOf } from "./scene";
import { DESIGNS, aLab, aPoint } from "./testing/designs";

const lab = DESIGNS.clinic!;
const scene = sceneOf(lab, reachOf(lab));
const sizes = measureAll(scene.things.values(), plain.card, (t) => t.length / 2);
const at = plain.arrange(scene, sizes);
const area = scene.areas[1]!;
const [one, two] = area.things as [string, string];

describe("where the person put things", () => {
  it("changes nothing when nothing was put anywhere", () => {
    const p = placed(at, scene, new Map());
    expect(p.boxes).toBe(at.boxes);
    expect(p.bounds).toBe(at.bounds);
  });

  it("stands over what the look says, for that one alone", () => {
    const p = placed(at, scene, new Map([[one, { x: 5000, y: -4000 }]]));
    expect(p.boxes.get(one)).toMatchObject({ x: 5000, y: -4000, w: at.boxes.get(one)!.w });
    for (const [id, b] of at.boxes) if (id !== one) expect(p.boxes.get(id)).toBe(b);
    // far away it stands alone: the ground of its area does not reach over the others
    expect(p.areas.get(area.id)!.box.w).toBeLessThanOrEqual(at.areas.get(area.id)!.box.w);
    expect(p.bounds.x + p.bounds.w).toBeGreaterThan(5000);
  });

  it("lets the ground of an area grow with what is put beside it", () => {
    const was = at.areas.get(area.id)!.box;
    const p = placed(at, scene, new Map([[one, { x: was.x + was.w + 60, y: was.y + 200 }]]));
    const now = p.areas.get(area.id)!.box;
    expect(now.x + now.w).toBeGreaterThanOrEqual(was.x + was.w + 60 + at.boxes.get(one)!.w);
    expect(p.areas.get(area.id)!.head).toEqual(at.areas.get(area.id)!.head);
  });

  it("takes along what stands in an area, and leaves a thing where it was put itself", () => {
    const c = at.areas.get(area.id)!.head;
    const p = placed(at, scene, new Map([[area.id, { x: c.x + 700, y: c.y - 90 }], [one, { x: 1, y: 2 }]]));
    expect(p.boxes.get(one)).toMatchObject({ x: 1, y: 2 });
    expect(p.boxes.get(two)).toMatchObject({ x: at.boxes.get(two)!.x + 700, y: at.boxes.get(two)!.y - 90 });
    expect(p.areas.get(area.id)!.head.x).toBe(at.areas.get(area.id)!.head.x + 700);
  });

  it("comes to the same whether an area is carried or stands there afterwards", () => {
    const kept = new Map([[one, { x: 40, y: 60 }]]);
    const from = placed(at, scene, kept);
    const load = { things: new Map(area.things.map((t) => [t, from.boxes.get(t)!])), area: { id: area.id, head: from.areas.get(area.id)!.head } };
    const told = carriedTo(load, { x: 300, y: 10 }, kept);
    expect([...told.keys()]).toEqual([area.id, one]);
    const now = placed(at, scene, new Map([...kept, ...told]));
    for (const id of area.things) expect(now.boxes.get(id)).toMatchObject({ x: from.boxes.get(id)!.x + 300, y: from.boxes.get(id)!.y + 10 });
  });

  it("puts an idea outside of all areas, near what it would touch, and over nothing", () => {
    const own = aLab({ points: [aPoint("x", "a")], ideas: ["i", "j"].map((id) => ({ id, name: id, text: "", state: "open", changes: [], touches: ["x"] })) });
    const s = sceneOf(own, reachOf(own));
    const z = measureAll(s.things.values(), plain.card, (t) => t.length / 2);
    const p = seated(plain.arrange({ ...s, things: new Map([["x", s.things.get("x")!]]) }, z), s, z);
    expect([...p.boxes.keys()].sort()).toEqual(["i", "j", "x"]);
    const [i, j] = [p.boxes.get("i")!, p.boxes.get("j")!];
    for (const b of [i, j]) {
      for (const o of [...p.areas.values()].map((a) => a.box).concat(p.heart)) expect(meet(b, o)).toBe(false);
      expect(apart(b, p.boxes.get("x")!)).toBeLessThan(400);
    }
    expect(meet(i, j)).toBe(false);
  });

  it("brings what hangs under a decision, all the way down", () => {
    const own = aLab({ points: ["x", "y", "z", "o"].map((id) => aPoint(id, "a")), links: [{ point: "y", on: "x", why: "" }, { point: "z", on: "y", why: "" }] });
    expect(withHanging(["x"], sceneOf(own, reachOf(own)))).toEqual(new Set(["x", "y", "z"]));
  });
});
