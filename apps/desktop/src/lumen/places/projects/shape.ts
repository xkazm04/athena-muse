// Whether a word lies on a figure (ADR NEXT-sp): the outline of the thing and the lines between its stars as straight
// pieces, and a box against them. Arithmetic only.

import type { Box } from "./sky";

export type Spot = readonly [x: number, y: number];
export type Piece = readonly [Spot, Spot];

/** A curve becomes so many straight pieces: a name is kept further away than what is lost by it. */
const PIECES = 5;

/** The outline of a path of M, H, V, L, Q, C, A and Z, each with places of the whole field: a ring of points for every
 *  part of it. An arc is only ever a hole in a thing here, and goes straight. */
export function ringsOf(path: string): Spot[][] {
  const rings: Spot[][] = [];
  let ring: Spot[] = [];
  let at: Spot = [0, 0];
  const to = (p: Spot) => {
    ring.push(p);
    at = p;
  };
  for (const [, way, rest] of path.matchAll(/([MHVLQCAZ])([^MHVLQCAZ]*)/g)) {
    const n = (rest!.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const spot = (i: number): Spot => [n[i]!, n[i + 1]!];
    if (way === "Z" && ring.length) to(ring[0]!);
    if (way === "H") for (const x of n) to([x, at[1]]);
    if (way === "V") for (const y of n) to([at[0], y]);
    if (way === "M") rings.push((ring = []));
    if (way === "M" || way === "L") for (let i = 0; i < n.length; i += 2) to(spot(i));
    if (way === "A") for (let i = 5; i < n.length; i += 7) to(spot(i));
    if (way === "Q") for (let i = 0; i < n.length; i += 4) curve([at, spot(i), spot(i + 2)]).forEach(to);
    if (way === "C") for (let i = 0; i < n.length; i += 6) curve([at, spot(i), spot(i + 2), spot(i + 4)]).forEach(to);
  }
  return rings;
}
/** The points on a curve with these handles, without its first one. */
const curve = (handles: readonly Spot[]): Spot[] =>
  Array.from({ length: PIECES }, (_, i) => {
    let row = handles;
    const t = (i + 1) / PIECES;
    while (row.length > 1) row = row.slice(1).map((b, k): Spot => [row[k]![0] + (b[0] - row[k]![0]) * t, row[k]![1] + (b[1] - row[k]![1]) * t]);
    return row[0]!;
  });

export const piecesOf = (ring: readonly Spot[]): Piece[] => ring.slice(1).map((p, i) => [ring[i]!, p] as const);

export const grown = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 });

/** A straight piece goes through a box, or lies in it. */
export function crosses([[ax, ay], [bx, by]]: Piece, box: Box): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, low, size] of [[ax, bx - ax, box.x, box.w], [ay, by - ay, box.y, box.h]] as const) {
    if (!d) {
      if (p < low || p > low + size) return false;
      continue;
    }
    const [a, b] = [(low - p) / d, (low + size - p) / d];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}

/** A point lies in a ring. */
export const within = (ring: readonly Spot[], [x, y]: Spot): boolean =>
  ring.reduce((is, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]!;
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !is : is;
  }, false);

/** Anything of these rings lies under a box: their edge goes through it, or it is all inside one. */
export const under = (rings: readonly (readonly Spot[])[], box: Box): boolean => rings.some((r) => piecesOf(r).some((p) => crosses(p, box)) || within(r, [box.x + box.w / 2, box.y + box.h / 2]));
