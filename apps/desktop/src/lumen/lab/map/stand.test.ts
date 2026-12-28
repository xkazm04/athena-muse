// Every place stays: what changes in a design moves nothing that was not touched, in every look.
import { describe, expect, it } from "vitest";
import type { Lab } from "../../../lib/contract";
import { meet } from "../../canvas/camera";
import type { Box, Spot } from "../../canvas/types";
import { reachOf } from "../views/reach";
import type { Look } from "./look";
import { branches } from "./looks/branches";
import { islands } from "./looks/islands";
import { pages } from "./looks/pages";
import { plain } from "./looks/plain";
import { measureAll } from "./measure";
import { placed, type Spots } from "./place";
import { sceneOf } from "./scene";
import { largeIn, sameSettled, stand, type Settled } from "./stand";
import { DESIGNS, aPoint, chance } from "./testing/designs";

const LOOKS: Look[] = [branches, islands, pages, plain];
const letters = (t: string) => t.length * 0.52;

function table(look: Look, lab: Lab, spots: Spots = new Map()) {
  let settled: Settled | null = null;
  let now = lab;
  const draw = (to: Lab = now, not?: ReadonlySet<string>) => {
    now = to;
    const scene = sceneOf(now, reachOf(now), largeIn(settled, look, !not));
    const sizes = measureAll(scene.things.values(), look.card, letters);
    const s = stand(settled, scene, sizes, look, spots, not);
    settled = s.settled;
    const at = placed(s.at, scene, spots);
    return { at, scene, sizes, settled };
  };
  return { draw, lab: () => now, settled: () => settled!, put: (more: Spots) => void (spots = new Map([...spots, ...more])), restore: (to: Settled) => void (settled = to) };
}
const over = (boxes: ReadonlyMap<string, Box>, gap = 0) => {
  const all = [...boxes];
  return all.flatMap(([a, x], i) => all.slice(i + 1).flatMap(([b, y]) => (meet(x, y, gap) ? [`${a}/${b}`] : [])));
};
const movedIn = (was: ReadonlyMap<string, Spot>, now: ReadonlyMap<string, Spot>) => [...was].filter(([id, b]) => now.has(id) && Math.hypot(now.get(id)!.x - b.x, now.get(id)!.y - b.y) > 1).map(([id]) => id);

type Drawn = ReturnType<ReturnType<typeof table>["draw"]>;
/** Those that moved, and for how many of them no reason stands in their own area: a card there that got larger, or one that
 *  is new. */
function movedFor(was: Drawn, now: Drawn): { moved: string[]; without: string[] } {
  const moved = movedIn(was.at.boxes, now.at.boxes);
  const larger = [...now.at.boxes].filter(([id, b]) => !was.at.boxes.has(id) || b.h > was.at.boxes.get(id)!.h + 0.5 || b.w > was.at.boxes.get(id)!.w).map(([id]) => now.scene.things.get(id)!.area);
  return { moved, without: moved.filter((id) => !larger.includes(now.scene.things.get(id)!.area)) };
}

/** Twenty changes one after another: 12 new, 4 reworded, 4 taken out. */
function* twenty(first: Lab, r: () => number): Generator<{ lab: Lab; what: "new" | "words" | "out"; id: string }> {
  let lab = first;
  const alive = () => lab.points.filter((p) => p.state !== "out");
  const one = () => alive()[Math.floor(r() * alive().length)]!;
  const order = ["new", "new", "words", "new", "out", "new", "new", "words", "new", "out", "new", "new", "words", "new", "out", "new", "new", "words", "new", "out"] as const;
  for (const [i, what] of order.entries()) {
    const on = one();
    if (what === "new") {
      const id = `n${i}`;
      lab = { ...lab, points: [...lab.points, aPoint(id, on.area, { name: "A thought that came later on", text: "It says what somebody thought of only after the rest of it stood there." })], links: r() < 0.7 ? [...lab.links, { point: id, on: on.id, why: "" }] : lab.links };
      yield { lab, what, id };
    } else if (what === "words") {
      lab = { ...lab, points: lab.points.map((p) => (p.id === on.id ? { ...p, text: `${p.text} And one more sentence, which was not there before and takes a line or two.` } : p)) };
      yield { lab, what, id: on.id };
    } else {
      lab = { ...lab, points: lab.points.map((p) => (p.id === on.id ? { ...p, state: "out" as const } : p)) };
      yield { lab, what, id: on.id };
    }
  }
}

describe.each(LOOKS.map((l) => [l.id, l] as const))("places in %s", (_id, look) => {
  it("are what the look arranges the first time, and the same again tomorrow", () => {
    for (const lab of Object.values(DESIGNS)) {
      const t = table(look, lab);
      const first = t.draw();
      const again = t.draw();
      expect(movedIn(first.at.boxes, again.at.boxes)).toEqual([]);
      expect(sameSettled(first.settled, again.settled)).toBe(true);
      expect(again.at.heart).toMatchObject({ x: first.at.heart.x, y: first.at.heart.y, w: first.at.heart.w });
      for (const [id, a] of first.at.areas) expect(again.at.areas.get(id)).toMatchObject({ head: a.head, box: a.box });
    }
  });

  it("stay through twenty changes; only a card that got more words makes others of its area go down", () => {
    const report: string[] = [];
    for (const [name, lab] of Object.entries(DESIGNS)) {
      const t = table(look, lab);
      let was = t.draw();
      let far = 0;
      for (const { lab: next, what, id } of twenty(lab, chance(7))) {
        const now = t.draw(next);
        const { moved, without } = movedFor(was, now);
        expect(over(now.at.boxes), `${name} ${what} ${id}`).toEqual([]);
        expect(without, `${name} ${what} ${id}`).toEqual([]);
        if (what === "out") expect(moved).toEqual([]);
        if (moved.length) report.push(`${name} ${what} ${id}: ${moved.length}`);
        for (const [a, p] of was.at.areas) expect(now.at.areas.get(a)!.head).toEqual(p.head);
        if (what === "new") {
          const [b, g] = [now.at.boxes.get(id)!, was.at.areas.get(now.scene.things.get(id)!.area!)!.box];
          far = Math.max(far, b.x - g.x - g.w, g.x - b.x - b.w, b.y - g.y - g.h, g.y - b.y - b.h);
          // on no other area's ground
          for (const [a, p] of now.at.areas) if (a !== now.scene.things.get(id)!.area) expect(meet(p.box, b)).toBe(false);
        }
        was = now;
      }
      report.push(`${name}: at most ${Math.round(far)} px from its area`);
    }
    if (process.env.SAY) console.log(look.id, report.join("\n"));
  });

  it("comes back to its place when it was taken out and is there again", () => {
    const lab = DESIGNS.clinic!;
    const t = table(look, lab);
    const was = t.draw();
    const id = lab.points.find((p) => p.state === "kept")!.id;
    t.draw({ ...lab, points: lab.points.map((p) => (p.id === id ? { ...p, state: "out" as const } : p)) });
    expect(t.draw(lab).at.boxes.get(id)).toEqual(was.at.boxes.get(id));
  });

  it("a new one never lands on what the person put somewhere, nor where they took it from", () => {
    const lab = DESIGNS.clinic!;
    const t = table(look, lab);
    const was = t.draw();
    const up = lab.points.find((p) => p.state === "kept" && !(was.scene.hangs.get(p.id) ?? []).length)!;
    const add = (id: string) => ({ ...t.lab(), points: [...t.lab().points, aPoint(id, up.area)], links: [...t.lab().links, { point: id, on: up.id, why: "" }] });
    const free = t.draw(add("a")).at.boxes.get("a")!;
    // where the next one would go somebody has put a card
    const next = table(look, lab);
    next.draw();
    const other = lab.points.find((p) => p.state === "kept" && p.id !== up.id && p.area !== up.area)!;
    next.put(new Map([[other.id, { x: free.x + 5, y: free.y + 5 }]]));
    const now = next.draw(add("a"));
    expect(now.at.boxes.get(other.id)).toMatchObject({ x: free.x + 5, y: free.y + 5 });
    expect(over(now.at.boxes).filter((o) => o.split("/").includes("a"))).toEqual([]);
    expect(movedIn(was.at.boxes, new Map([...now.at.boxes].filter(([id]) => id !== other.id)))).toEqual([]);
  });

  it("only shown, it moves nothing and nothing of it is kept", () => {
    const lab = DESIGNS.bakery!;
    const t = table(look, lab);
    const was = t.draw();
    const on = lab.points.filter((p) => p.state === "kept");
    const ghosts = on.slice(0, 8).map((p, i) => aPoint(`g${i}`, p.area));
    const now = t.draw({ ...lab, points: [...lab.points, ...ghosts], links: [...lab.links, ...ghosts.map((g, i) => ({ point: g.id, on: on[i]!.id, why: "" }))] }, new Set(ghosts.map((g) => g.id)));
    expect(movedIn(was.at.boxes, now.at.boxes)).toEqual([]);
    expect(over(now.at.boxes)).toEqual([]);
    expect([...now.settled.keys()].filter((id) => id.startsWith("g"))).toEqual([]);
  });

  it("a design that grows from nothing keeps every place, area by area", () => {
    const lab = DESIGNS.train!;
    const t = table(look, { ...lab, areas: [], points: [], links: [], ideas: [], clashes: [] });
    let was = t.draw();
    for (let n = 1; n <= lab.areas.length; n++) {
      const areas = lab.areas.slice(0, n);
      const here = new Set(areas.map((a) => a.id));
      const now = t.draw({ ...lab, areas, points: lab.points.filter((p) => here.has(p.area)), ideas: [] });
      expect(movedFor(was, now).without).toEqual([]);
      expect(over(now.at.boxes)).toEqual([]);
      expect(over(new Map([...now.at.areas].map(([id, a]) => [id, a.box])))).toEqual([]);
      was = now;
    }
  });
});
