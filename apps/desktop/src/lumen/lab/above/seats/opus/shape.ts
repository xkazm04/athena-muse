// A design as numbers: what is under what, how much, and in which state. Everything after works on the index of a place. Pure.

import type { AboveDesign, AbovePlace, AboveState } from "../../design";

export interface Node {
  i: number;
  id: string;
  place: AbovePlace;
  up: number;
  kids: number[];
  depth: number;
  /** The place itself and all under it. */
  size: number;
  /** The area it lies in; -1 for the middle. */
  area: number;
  /** One past the last place under it, in reading order. */
  end: number;
  /** Its number in reading order. */
  nth: number;
  has: Record<AboveState, number>;
}
export interface Shape {
  design: AboveDesign;
  nodes: readonly Node[];
  at: ReadonlyMap<string, number>;
  /** Reading order: a place, then all under it. */
  order: readonly number[];
}

export function shapeOf(design: AboveDesign): Shape {
  const at = new Map<string, number>();
  const nodes: Node[] = [];
  for (const place of design.places) {
    if (at.has(place.id)) continue;
    const i = nodes.length;
    const up = i === 0 ? -1 : (at.get(place.up ?? "") ?? 0);
    const over = nodes[up];
    at.set(place.id, i);
    nodes.push({ i, id: place.id, place, up, kids: [], depth: over ? over.depth + 1 : 0, size: 1, area: !over ? -1 : over.depth === 0 ? i : over.area, end: 0, nth: 0, has: { kept: 0, draft: 0, open: 0, empty: 0, [place.state]: 1 } });
    over?.kids.push(i);
  }
  for (let i = nodes.length - 1; i > 0; i--) {
    const n = nodes[i]!;
    const over = nodes[n.up]!;
    over.size += n.size;
    for (const s of ["kept", "draft", "open", "empty"] as const) over.has[s] += n.has[s];
  }
  const order: number[] = [];
  const go = (i: number): void => {
    const n = nodes[i]!;
    n.nth = order.length;
    order.push(i);
    n.kids.forEach(go);
    n.end = order.length;
  };
  if (nodes.length) go(0);
  return { design, nodes, at, order };
}

/** Whether `i` lies in `root` or is it. */
export const within = (shape: Shape, root: number, i: number): boolean => {
  const [r, n] = [shape.nodes[root]!, shape.nodes[i]!];
  return n.nth >= r.nth && n.nth < r.end;
};

/** The names over a place, from its area down to the one right over it. */
export function wayTo(shape: Shape, i: number): number[] {
  const way: number[] = [];
  for (let n = shape.nodes[i]!; n.up > 0; n = shape.nodes[n.up]!) way.unshift(n.up);
  return way;
}
