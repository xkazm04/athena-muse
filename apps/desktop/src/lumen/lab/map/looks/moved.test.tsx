// The hand in every look: whatever is carried somewhere, the ground is drawn and each card keeps a line to what it hangs on.
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tidy } from "../../../../testing/tidy";
import { grow, meet } from "../../../canvas/camera";
import type { Box, Spot } from "../../../canvas/types";
import { reachOf } from "../../views/reach";
import type { Look } from "../look";
import { measureAll } from "../measure";
import { HEART, placed, withHanging, type Spots } from "../place";
import { sceneOf } from "../scene";
import { DESIGNS } from "../testing/designs";
import { mapOf, onAPage } from "../testing/map";
import { branches } from "./branches";
import { islands } from "./islands";
import { pages } from "./pages";

onAPage();
tidy();

/** The lines each look draws from a card to what it hangs on. */
const LINES: Record<string, string> = { branches: ".lm-br-limb, .lm-br-loose", islands: ".lm-isl-road", pages: ".lm-pg-stand path" };

/** Every point a path goes through or bends to. */
function points(d: string, by: Spot): Spot[] {
  const out: Spot[] = [];
  let at = { x: 0, y: 0 };
  for (const [, how, rest] of d.matchAll(/([MLCQHVhZ])([^MLCQHVhZ]*)/g)) {
    const n = (rest!.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    if (how === "H") at = { ...at, x: n[0]! };
    else if (how === "h") at = { ...at, x: at.x + n[0]! };
    else if (how === "V") at = { ...at, y: n[0]! };
    else for (let i = 0; i + 1 < n.length; i += 2) out.push((at = { x: n[i]!, y: n[i + 1]! }));
    out.push(at);
  }
  return out.map((p) => ({ x: p.x + by.x, y: p.y + by.y }));
}

describe.each([branches, islands, pages].map((l) => [l.id, l] as const))("carried somewhere in %s", (id, look: Look) => {
  const lab = DESIGNS.clinic!;
  const scene = sceneOf(lab, reachOf(lab));
  const at = look.arrange(scene, measureAll(scene.things.values(), look.card, (t) => t.length * 0.52));
  const drawn = (spots: Spots) => {
    const now = placed(at, scene, spots);
    const page = render(<look.Ground scene={scene} at={now} distance="mid" quiet={false} />);
    const all = [...page.container.querySelectorAll<SVGPathElement>(LINES[id]!)].flatMap((p) => {
      const move = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(p.closest("g[transform]")?.getAttribute("transform") ?? "");
      return points(p.getAttribute("d") ?? "", { x: Number(move?.[1] ?? 0), y: Number(move?.[2] ?? 0) });
    });
    page.unmount();
    expect(all.some((p) => Number.isNaN(p.x) || Number.isNaN(p.y))).toBe(false);
    /** A line comes to its edge. */
    const tied = (b: Box) => all.some((p) => meet(grow(b, 8), { ...p, w: 0, h: 0 }));
    return { now, tied };
  };
  const kids = (t: string) => scene.hangs.get(t) ?? [];
  // in Branches an area has a line to each of its own too
  const hung = (ids: Iterable<string>) => [...ids].filter((t) => id === "branches" || scene.things.get(t)!.under);
  const far = [{ x: 9000, y: 300 }, { x: -8000, y: -500 }, { x: 300, y: 7000 }, { x: -200, y: -6500 }];

  it("one card", () => {
    const one = [...scene.things.values()].find((t) => t.under && !kids(t.id).length)!;
    for (const to of far) {
      const { now, tied } = drawn(new Map([[one.id, to]]));
      expect(tied(now.boxes.get(one.id)!), JSON.stringify(to)).toBe(true);
    }
  });

  it("one with others hanging on it, together and alone", () => {
    const one = [...scene.things.values()].filter((t) => t.under && kids(t.id).length)[0] ?? [...scene.things.values()].find((t) => kids(t.id).length)!;
    const own = at.boxes.get(one.id)!;
    for (const to of far) {
      const all = withHanging([one.id], scene);
      const spots = new Map([...all].map((t) => [t, { x: at.boxes.get(t)!.x - own.x + to.x, y: at.boxes.get(t)!.y - own.y + to.y }]));
      const { now, tied } = drawn(spots);
      for (const t of hung(all)) expect(tied(now.boxes.get(t)!), `${t} ${JSON.stringify(to)}`).toBe(true);
      const alone = drawn(new Map([[one.id, to]]));
      for (const t of [...hung([one.id]), ...kids(one.id)]) expect(alone.tied(alone.now.boxes.get(t)!), `${t} ${JSON.stringify(to)}`).toBe(true);
    }
  });

  it("a whole area, also to the other side of the middle, and the middle itself", () => {
    for (const area of scene.areas)
      for (const to of far) {
        const { now, tied } = drawn(new Map([[area.id, to]]));
        expect(now.areas.get(area.id)!.head.x).toBeCloseTo(to.x, 3);
        for (const t of hung(area.things)) expect(tied(now.boxes.get(t)!), `${t} ${JSON.stringify(to)}`).toBe(true);
      }
    const { now } = drawn(new Map([[HEART, { x: 4000, y: 4000 }]]));
    expect(now.heart).toMatchObject({ x: 4000, y: 4000 });
  }, 30_000);

  it("with the hand itself: nothing breaks and it is told", () => {
    const onPlace = vi.fn();
    const m = mapOf(lab, { look, onPlace });
    const one = lab.points.find((p) => m.thing(p.id))!.id;
    m.press(m.thing(one), { x: 300, y: 300 }, { ctrlKey: true });
    m.pull({ x: 700, y: 500 }, { ctrlKey: true });
    m.let({ x: 700, y: 500 }, { ctrlKey: true });
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(m.thing(one)).toBeTruthy();
  });
});
