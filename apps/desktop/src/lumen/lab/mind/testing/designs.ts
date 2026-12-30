// What the map's tests are held against: the bench's four invented designs, and designs and trees made by chance from a
// number, so that a test that fails does it again.

import type { Lab, LabPoint } from "../../../../lib/contract";
import type { Size } from "../../../canvas/types";

const files = import.meta.glob<{ default: Lab }>("../../../../../bench/canvas/designs/*.json", { eager: true });
export const DESIGNS: Readonly<Record<string, Lab>> = Object.fromEntries(Object.entries(files).map(([path, m]) => [/([^/]+)\.json$/.exec(path)![1]!, { ...m.default, next: m.default.next ?? [], lacks: m.default.lacks ?? [] }]));

/** 0 to 1, the same row for the same number (mulberry32). */
export function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const between = (r: () => number, from: number, to: number): number => from + r() * (to - from);

/** A tree of `n` things named 0 to n-1 with sizes of every kind; 0 is its root. */
export function aTree(r: () => number, n: number): { hangs: Map<string, string[]>; sizeOf: (id: string) => Size } {
  const hangs = new Map<string, string[]>();
  const sizes = new Map<string, Size>();
  for (let i = 0; i < n; i++) {
    sizes.set(String(i), { w: Math.round(between(r, 40, 620)), h: Math.round(between(r, 30, 300)) });
    if (!i) continue;
    const under = String(Math.floor(r() * i));
    hangs.set(under, [...(hangs.get(under) ?? []), String(i)]);
  }
  return { hangs, sizeOf: (id) => sizes.get(id)! };
}

export const aPoint = (id: string, area: string, over: Partial<LabPoint> = {}): LabPoint => ({ id, area, name: `Name of ${id}`, text: `What ${id} says`, state: "kept", origin: "person", at_rev: 1, ...over });

export const aLab = (over: Partial<Lab> = {}): Lab => ({
  space_id: "s",
  name: "A design",
  sentence: "What it is about",
  rev: 1,
  areas: [
    { id: "a", name: "Money", about: "", state: "kept", hue: 40 },
    { id: "b", name: "People", about: "", state: "kept", hue: 200 },
  ],
  points: [],
  links: [],
  clashes: [],
  ideas: [],
  out: [],
  next: [],
  lacks: [],
  asks: [],
  doing: [],
  rounds: 0,
  tools: DESIGNS.clinic!.tools,
  ...over,
});

/** A design by chance: rings, ties twice, ties to itself and to what is not there come up in it, as a model writes them. */
export function anyLab(r: () => number, points = 30): Lab {
  const areas = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, i) => ({ id: `a${i}`, name: `Area ${i}`, about: "", state: "kept" as const, hue: i * 60 }));
  const id = () => `p${Math.floor(r() * (points + 2))}`;
  return aLab({
    areas,
    points: Array.from({ length: points }, (_, i) => aPoint(`p${i}`, areas[Math.floor(r() * areas.length)]!.id, { state: r() < 0.1 ? "out" : r() < 0.3 ? "draft" : "kept" })),
    links: Array.from({ length: Math.floor(points * 1.6) }, () => ({ point: id(), on: id(), why: "" })),
  });
}
