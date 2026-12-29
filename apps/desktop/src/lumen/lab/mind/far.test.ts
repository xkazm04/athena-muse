// From far away the names of the areas and the middle stand on nothing, in the four designs at the smallest "Whole map" there is.
import { describe, expect, it } from "vitest";
import { LAB_LOOSE } from "../../../lib/contract";
import { DESIGNS } from "./testing/designs";
import { arrange, boundsOf } from "./arrange";
import { drawnAt, FAR, sizesFrom } from "./far";
import { atDepth } from "./folds";
import { sizesOf, TYPE } from "./size";
import { HEART, treeOf } from "./tree";

const SAY = { draft: "draft", idea: "idea", more: (n: number) => `${n} more`, carries: (n: number) => `carries ${n}` };
/** What the window leaves the map, in px: 1440 x 900, 1280 x 720, and that with a long line over it. */
const ROOMS = [[1400, 600], [1240, 420], [1240, 340]] as const;

describe("names from far away", () => {
  it("grow from the end of their line the drawing holds, also where what is said under them is wider", () => {
    const tree = treeOf(DESIGNS.school!);
    const laid = arrange(tree, atDepth(2), sizesOf(tree, (x) => x.length / 2, SAY));
    for (const id of tree.areas) {
      const [p, left] = [laid.at.get(id)!, tree.twigs.get(id)!.side < 0];
      const [one, two] = [drawnAt(id, p, { by: 1 }, laid, tree), drawnAt(id, p, { by: 2 }, laid, tree)];
      expect(one.x).toBeCloseTo(left ? p.x + p.w - p.tw : p.x);
      expect(one.w).toBe(p.tw);
      // mind.css: from its right end where it hangs to the left, and the other way round where its branch rises first
      const right = left !== !!laid.roots.get(id)?.rise;
      expect(right ? two.x + two.w : two.x).toBeCloseTo(right ? one.x + one.w : one.x);
    }
  });
  it.each(Object.entries(DESIGNS).flatMap(([name, lab]) => ([1, 2, 3] as const).map((depth) => ({ name, lab, depth }))))("lie on nothing in $name, unfolded to $depth, and can be read", ({ lab, depth, name }) => {
    for (const ask of [null, ...lab.asks]) {
      const tree = treeOf(lab, ask);
      const laid = arrange(tree, atDepth(depth), sizesOf(tree, (x) => x.length / 2, SAY));
      const all = boundsOf(laid.at.values());
      for (const [w, h] of ROOMS)
        for (const [i, z] of [Math.min(1, w / all.w, h / all.h), 0.2, 0.3, 0.41, 0.5, 0.7].entries()) {
          const by = sizesFrom(z, laid, tree);
          const drawn = [...laid.at].flatMap(([id, p]) => {
            const n = by.get(id) ?? { by: z < FAR ? 0 : 1 };
            return n.by ? [{ id, ...(by.has(id) ? drawnAt(id, p, n, laid, tree) : p) }] : [];
          });
          const on = drawn.flatMap((a, i) => drawn.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} on ${b.id}`));
          expect(on, `${name} at ${z}`).toEqual([]);
          for (const [id, n] of by) if (n.by && z < FAR) expect(n.by * z * TYPE[id === HEART ? "heart" : "area"].size).toBeGreaterThan(11.9);
          expect(by.get(HEART)!.by).toBeGreaterThan(0);
          const gone = [...by].filter(([, n]) => !n.by).map(([id]) => id);
          // all of it as large as it fits: nearly all of them are read
          if (!i) expect(gone.length, `${name} at ${z}`).toBeLessThanOrEqual(2);
        }
    }
  });
});

describe("a thought written on empty ground", () => {
  it("stands where it was written, and beside what comes to stand there, however much is unfolded", () => {
    for (const lab of Object.values(DESIGNS)) {
      const loose = { ...lab.points[0]!, id: "p_loose", area: LAB_LOOSE, name: "Right here", text: "Right here" };
      const area = { ...lab.areas[0]!, id: LAB_LOOSE, name: "Not sorted yet", about: "Not sorted yet" };
      const tree = treeOf({ ...lab, areas: [...lab.areas, area], points: [...lab.points, loose] });
      const sizes = sizesOf(tree, (x) => x.length / 2, SAY);
      for (const depth of [2, 3] as const)
        for (const spot of [{ x: 4000, y: 4000 }, { x: 300, y: 0 }, { x: -500, y: 200 }]) {
          const { at } = arrange(tree, atDepth(depth), sizes, new Map([["p_loose", spot]]));
          const it = at.get("p_loose")!;
          if (spot.x === 4000) expect({ x: it.x, y: it.y }).toEqual(spot);
          for (const [id, b] of at) if (id !== "p_loose") expect(it.x < b.x + b.w && b.x < it.x + it.w && it.y < b.y + b.h && b.y < it.y + it.h, `${lab.name} ${id}`).toBe(false);
        }
    }
  });
});
