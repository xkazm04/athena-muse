import { describe, expect, it } from "vitest";
import type { AboveDesign, AbovePlace, AboveState } from "../../design";
import { lay, roomy, shareOut, wrap, type Laid, type Letters } from "./lay";
import { finder, gather, linksOf, tiesOf } from "./reach";
import { sceneOf, settle, type Lit } from "./settle";
import { shapeOf } from "./shape";
import { columnsOf, endOfOut, longOf, wayAlong } from "./veins";

const letters: Letters = { scale: 1, measure: (t, level) => t.length * (level === 3 ? 12 : level === 2 ? 8.6 : 7.4) };
/** An invented design: `areas` areas of very different sizes, four deep, the same for the same numbers. */
function made(areas: number, about: number): AboveDesign {
  let seed = 7;
  const next = (n: number): number => Math.floor(((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
  const words = ["Bread", "The oven", "Who comes early", "Flour from the mill", "Price", "The window", "Saturdays", "What is left over", "Helpers", "Rye"];
  const states: AboveState[] = ["kept", "kept", "draft", "open", "empty"];
  const places: AbovePlace[] = [{ id: "heart", up: null, name: "A bakery", text: "", state: "kept" }];
  const put = (id: string, up: string): void => void places.push({ id, up, name: `${words[next(10)]} ${id}`, text: next(2) ? "Two dozen before seven." : "", state: states[next(5)]! });
  for (let a = 0; a < areas; a++) {
    put(`a${a}`, "heart");
    const groups = 2 + next(8);
    for (let g = 0; g < groups; g++) {
      put(`a${a}g${g}`, `a${a}`);
      for (let o = next(Math.max(1, Math.round((2 * about * (1 + a % 3)) / (areas * groups * 5)))); o >= 0; o--) {
        put(`a${a}g${g}o${o}`, `a${a}g${g}`);
        for (let l = next(8); l > 0; l--) put(`a${a}g${g}o${o}l${l}`, `a${a}g${g}o${o}`);
      }
    }
  }
  return { id: "made", places, ties: [{ from: "a0g0", to: "a1g0", why: "It needs it" }, { from: "a1g0", to: "a2g1" }, { from: "a3g0", to: "a0g0o0" }], hues: {} };
}
const all = (l: Laid): number[] => l.cols.flatMap((c) => c.rows.flatMap((r) => r.ids));
const called = (d: ReturnType<typeof shapeOf>) => (i: number) => d.nodes[i]!.place.name;

describe("the page seen from a height", () => {
  it.each([[9, 90, 1280, 534], [9, 627, 1440, 714], [9, 1400, 1440, 714], [14, 2400, 1920, 894]])("has every place of %i areas and more than %i places once, inside its column", (areas, about, wide, high) => {
    const shape = shapeOf(made(areas, about));
    expect(shape.nodes.length).toBeGreaterThan(about * 0.7);
    const l = lay(shape, 0, wide, high, 84, letters);
    const stands = all(l);
    expect(new Set(stands).size).toBe(stands.length);
    expect(stands.length).toBe(shape.nodes.length - 1 - shape.nodes[0]!.kids.length);
    for (const c of l.cols) for (const r of c.rows) expect(r.y + r.h).toBeLessThanOrEqual(l.colH + 1);
    // most groups have their names, however much there is
    const named = new Set(l.cols.flatMap((c) => c.rows.filter((r) => r.level === 2).map((r) => r.ids[0])));
    const groups = shape.nodes.filter((n) => n.depth === 2);
    expect(groups.filter((n) => named.has(n.i)).length).toBeGreaterThan(groups.length * 0.7);
  });

  it("is the same page for the same design, and one place more moves few others", () => {
    const d = made(9, 627);
    const at = (x: AboveDesign): Map<string, [number, number]> => {
      const shape = shapeOf(x);
      const l = lay(shape, 0, 1440, 714, 84, letters);
      const s = sceneOf(shape, l, { lit: new Map(), fresh: [], sink: false, band: 84, called: called(shape) });
      return new Map(s.spots.flatMap((p, i) => (p ? [[shape.nodes[i]!.id, [p.x, p.y]]] : [])));
    };
    const was = at(d);
    expect(at(d)).toEqual(was);
    const far: number[] = [];
    const ups = d.places.filter((p) => p.up && p.up !== "heart").filter((_, i) => i % 23 === 0);
    for (const up of ups) {
      const now = at({ ...d, places: [...d.places, { id: "one more", up: up.id, name: "One more", text: "", state: "draft" }] });
      far.push([...was].filter(([id, [x, y]]) => Math.hypot(now.get(id)![0] - x, now.get(id)![1] - y) > 40).length / was.size);
    }
    far.sort((a, b) => a - b);
    expect(far[Math.floor(far.length / 2)]).toBeLessThan(0.03);
  });

  it("breaks names into lines that fit and never loses a word without saying so", () => {
    const m = (t: string): number => t.length;
    expect(wrap("flour from the mill", 10, 3, m)).toEqual(["flour from", "the mill"]);
    expect(wrap("flour from the old mill", 10, 2, m)).toEqual(["flour from", "the old m…"]);
    expect(wrap("", 10, 2, m)).toEqual([]);
  });

  it("gives every area a column and the large ones more", () => {
    expect(shareOut([4, 18, 14, 15], [1, 1, 1, 1], 8).reduce((a, b) => a + b)).toBe(8);
    expect(shareOut([1, 30, 1], [1, 1, 1], 6)).toEqual([1, 4, 1]);
    expect(shareOut([10, 10], [3, 1], 4)).toEqual([3, 1]);
    expect(roomy(100)).toBe(roomy(101));
  });
});

describe("what stands out", () => {
  it("stays where it is, and pushes only as far as it needs", () => {
    expect(settle([0, 20, 40], [20, 20, 20], [1, 1, 1], 100)).toEqual([0, 20, 40]);
    const [a, b, c] = settle([0, 20, 40], [20, 60, 20], [1, 8, 1], 100);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b! - a!).toBeGreaterThanOrEqual(20);
    expect(c! - b!).toBeGreaterThanOrEqual(60);
    expect(c! + 20).toBeLessThanOrEqual(100);
  });

  it("keeps its column, does not lie over another, and reads its reasons", () => {
    const shape = shapeOf(made(9, 627));
    const l = lay(shape, 0, 1440, 714, 84, letters);
    const lit = new Map<number, Lit>(shape.order.filter((i) => shape.nodes[i]!.depth > 1 && i % 17 === 0).map((i, n) => [i, { rank: n % 9 ? 3 : 17, says: "It cannot stand as it is, because the oven is cold by then and nobody is there.", open: n % 9 === 0 }]));
    const rest = sceneOf(shape, l, { lit: new Map(), fresh: [], sink: false, band: 84, called: called(shape) });
    const s = sceneOf(shape, l, { lit, fresh: [{ id: "new", name: "A second oven", on: shape.at.get("a0g0")!, deep: 1, lit: { rank: 5 } }], sink: true, band: 138, called: called(shape) });
    const at = columnsOf(rest);
    for (const o of s.outs) if (!o.fresh) expect(o.col).toBe(at.get(o.i));
    for (let c = 0; c < l.cols.length; c++) {
      const outs = s.outs.filter((o) => o.col === c).sort((a, b) => a.y - b.y);
      outs.forEach((o, i) => i && expect(o.y).toBeGreaterThanOrEqual(outs[i - 1]!.y + outs[i - 1]!.words.length * 19 + outs[i - 1]!.says.length * 20));
    }
    expect(s.outs.some((o) => o.fresh?.id === "new")).toBe(true);
    expect(s.outs.filter((o) => o.says.length).length).toBe([...lit.values()].filter((x) => x.open).length);
  });

  it("is reached along the branches, from the middle and from another place", () => {
    const shape = shapeOf(made(9, 300));
    const l = lay(shape, 0, 1440, 714, 84, letters);
    const lit = new Map<number, Lit>([[shape.at.get("a0g0")!, { rank: 1 }], [shape.at.get("a8g0")!, { rank: 1 }]]);
    const s = sceneOf(shape, l, { lit, fresh: [], sink: false, band: 84, called: called(shape) });
    const [a, b] = s.outs.map((o) => endOfOut(s, o));
    for (const lines of [wayAlong(s, 84, null, a!, 0), wayAlong(s, 84, a!, b!, 2)]) {
      for (const line of lines) line.forEach((p, i) => i && expect(p[0] === line[i - 1]![0] || p[1] === line[i - 1]![1] || lines.length > 1).toBe(true));
      expect(lines.reduce((n, line) => n + longOf(line), 0)).toBeGreaterThan(0);
    }
    expect(wayAlong(s, 84, a!, b!, 0)).toHaveLength(2);
  });
});

describe("what rests on what", () => {
  const shape = shapeOf(made(9, 300));
  const links = linksOf(shape, shape.design.ties);
  const id = (i: number): string => shape.nodes[i]!.id;
  it("is near and far, for a place and for all under it", () => {
    const t = tiesOf(shape, links, shape.at.get("a0g0")!);
    expect([...t.on.keys()].map(id)).toEqual(["a1g0"]);
    expect([...t.by.keys()].map(id)).toEqual(["a3g0"]);
    expect([...t.farOn].map(id)).toEqual(["a2g1"]);
  });
  it("is found by its words, names before texts", () => {
    const found = finder(shape)("oven");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((i) => /oven/i.test(shape.nodes[i]!.place.name))).toBe(true);
    expect(finder(shape)("o")).toEqual([]);
  });
  it("is gathered: everything under a place is that place", () => {
    const n = shape.nodes[shape.at.get("a0g1")!]!;
    const under = new Set(shape.order.slice(n.nth + 1, n.end));
    expect(gather(shape, under).map(id)).toEqual(["a0g1"]);
  });
});
