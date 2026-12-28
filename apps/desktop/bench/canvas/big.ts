// A design as large as nobody has yet: the four designs beside each other, again and again, until it holds `n` decisions,
// with some ties across. Made by code, so it is the same every time.

import type { Lab } from "../../src/lib/contract";

export function big(from: readonly Lab[], n: number): Lab {
  const out: Lab = { ...from[0]!, name: `${n} decisions`, sentence: "The four designs beside each other, again and again", areas: [], points: [], links: [], clashes: [], ideas: [] };
  for (let round = 0; out.points.length < n; round++)
    for (const [i, lab] of from.entries()) {
      const id = (x: string) => `${round}_${i}_${x}`;
      const points = lab.points.filter((p) => p.state !== "out").slice(0, n - out.points.length);
      if (!points.length) break;
      const here = new Set(points.map((p) => p.id));
      const last = out.points[0];
      const areas = new Set(points.map((p) => p.area));
      out.areas.push(...lab.areas.filter((a) => areas.has(a.id)).map((a) => ({ ...a, id: id(a.id) })));
      out.points.push(...points.map((p) => ({ ...p, id: id(p.id), area: id(p.area) })));
      out.links.push(...lab.links.filter((l) => here.has(l.point) && here.has(l.on)).map((l) => ({ ...l, point: id(l.point), on: id(l.on) })));
      if (last) out.links.push({ point: id(points[0]!.id), on: last.id, why: "" });
    }
  return out;
}
