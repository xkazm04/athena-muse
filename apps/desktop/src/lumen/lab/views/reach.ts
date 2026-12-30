// What rests on what, all the way through a design, as pure functions. A link says that one point rests on
// another; followed on, links make a structure: the few decisions much stands on, and what falls out of them.
// A model writes the links, so a ring can come up (a on b, b on c, c on a): a ring stands on one layer as one,
// and nothing here runs in circles.

import { LAB_LOOSE, type Lab, type LabLink } from "../../../lib/contract";

export interface Reach {
  /** What each point rests on directly, and what rests directly on it. */
  on: ReadonlyMap<string, readonly string[]>;
  by: ReadonlyMap<string, readonly string[]>;
  /** The layer each point stands on: 0 rests on nothing, every other one just above the highest it rests on. */
  layer: ReadonlyMap<string, number>;
  /** How many layers there are; 0 for a design without points. */
  layers: number;
  /** How many points rest on each one, directly or through others. */
  weight: ReadonlyMap<string, number>;
  /** Tied to nothing: it rests on nothing and nothing rests on it. */
  alone: ReadonlySet<string>;
}

const add = (to: Map<string, string[]>, key: string, value: string) => {
  const row = to.get(key);
  if (row) row.push(value);
  else to.set(key, [value]);
};

/** Everything met from `start` by following `next`, nearest first, without `start` itself. */
export function follow(start: Iterable<string>, next: ReadonlyMap<string, readonly string[]>): string[] {
  const from = [...start];
  const met = new Set(from);
  const out: string[] = [];
  let edge = from;
  while (edge.length) {
    const further: string[] = [];
    for (const id of edge)
      for (const to of next.get(id) ?? []) {
        if (met.has(to)) continue;
        met.add(to);
        out.push(to);
        further.push(to);
      }
    edge = further;
  }
  return out;
}

/** The rings of the links, each as one: Tarjan's strongly connected components without recursion. */
function knots(ids: readonly string[], next: ReadonlyMap<string, readonly string[]>): Map<string, number> {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const of = new Map<string, number>();
  const stack: string[] = [];
  let n = 0;
  let knot = 0;
  for (const root of ids) {
    if (index.has(root)) continue;
    const walk: { id: string; at: number }[] = [{ id: root, at: 0 }];
    while (walk.length) {
      const step = walk[walk.length - 1]!;
      const { id } = step;
      if (step.at === 0) {
        index.set(id, n);
        low.set(id, n++);
        stack.push(id);
      }
      const to = (next.get(id) ?? [])[step.at++];
      if (to !== undefined) {
        if (!index.has(to)) walk.push({ id: to, at: 0 });
        else if (!of.has(to)) low.set(id, Math.min(low.get(id)!, index.get(to)!));
        continue;
      }
      walk.pop();
      const under = walk[walk.length - 1];
      if (under) low.set(under.id, Math.min(low.get(under.id)!, low.get(id)!));
      if (low.get(id) !== index.get(id)) continue;
      for (let other = ""; other !== id; ) {
        other = stack.pop()!;
        of.set(other, knot);
      }
      knot++;
    }
  }
  return of;
}

export function reachOf(lab: Pick<Lab, "points" | "links">): Reach {
  const ids = lab.points.map((p) => p.id);
  const here = new Set(ids);
  const links: LabLink[] = lab.links.filter((l) => l.point !== l.on && here.has(l.point) && here.has(l.on));
  const on = new Map<string, string[]>();
  const by = new Map<string, string[]>();
  for (const l of links) {
    add(on, l.point, l.on);
    add(by, l.on, l.point);
  }
  const knot = knots(ids, on);
  // the layer of a ring: just above the highest thing outside it that any of its points rests on
  const members = new Map<number, string[]>();
  for (const id of ids) members.set(knot.get(id)!, [...(members.get(knot.get(id)!) ?? []), id]);
  const height = new Map<number, number>();
  // Tarjan closes a ring after everything it rests on, so the numbers already run from the ground up
  for (const k of [...members.keys()].sort((a, b) => a - b)) {
    let at = 0;
    for (const id of members.get(k)!) for (const to of on.get(id) ?? []) if (knot.get(to) !== k) at = Math.max(at, height.get(knot.get(to)!)! + 1);
    height.set(k, at);
  }
  const layer = new Map(ids.map((id) => [id, height.get(knot.get(id)!)!]));
  const parted = new Set(lab.points.flatMap((p) => p.under ?? []));
  return {
    on,
    by,
    layer,
    layers: ids.length ? Math.max(...layer.values()) + 1 : 0,
    weight: new Map(ids.map((id) => [id, follow([id], by).length])),
    // what is not sorted yet is tied to nothing because nobody came to it; a part is tied to its thing
    alone: new Set(lab.points.filter((p) => p.area !== LAB_LOOSE && !p.under && !parted.has(p.id) && !on.has(p.id) && !by.has(p.id)).map((p) => p.id)),
  };
}
