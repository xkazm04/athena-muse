// What of a look's drawing nothing may stand on or run over: its lines, and the names of the areas. A look keeps its lines
// to itself, so they are read here from where things stand. Pure.

import { OVER, boxToScreen, fit, grow, meet, mid } from "../../../canvas/camera";
import type { Box, Camera, Size, Spot, View } from "../../../canvas/types";
import type { Arrangement, AreaPlace, Look } from "../../map/look";
import { drawn } from "../../map/looks/branches/draw";
import { roadsOf } from "../../map/looks/islands/roads";
import type { Area, Scene } from "../../map/scene";
import { groundOf, type Ground } from "./free";

const curve = (a: Spot, b: Spot, c: Spot, d: Spot, n = 14): Spot[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const [t, u] = [i / n, 1 - i / n];
    const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return { x: p * a.x + q * b.x + r * c.x + s * d.x, y: p * a.y + q * b.y + r * c.y + s * d.y };
  });

/** An SVG path as rows of places; it knows the commands the looks write: M, L, H, V, C, Q and Z. */
export function rowsOf(d: string): Spot[][] {
  const out: Spot[][] = [];
  let at: Spot = { x: 0, y: 0 };
  for (const m of d.matchAll(/([MLHVCQZ])([^MLHVCQZ]*)/g)) {
    const n = (m[2]!.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    const p = (i: number): Spot => ({ x: n[i]!, y: n[i + 1]! });
    const row = out[out.length - 1];
    switch (m[1]) {
      case "M":
        out.push([(at = p(0))]);
        for (let i = 2; i + 1 < n.length; i += 2) out[out.length - 1]!.push((at = p(i)));
        break;
      case "L":
        for (let i = 0; i + 1 < n.length; i += 2) row!.push((at = p(i)));
        break;
      case "H":
        row!.push((at = { x: n[0]!, y: at.y }));
        break;
      case "V":
        row!.push((at = { x: at.x, y: n[0]! }));
        break;
      case "C":
        row!.push(...curve(at, p(0), p(2), p(4)));
        at = p(4);
        break;
      case "Q": {
        const [q, to] = [p(0), p(2)];
        row!.push(...curve(at, { x: (at.x + 2 * q.x) / 3, y: (at.y + 2 * q.y) / 3 }, { x: (to.x + 2 * q.x) / 3, y: (to.y + 2 * q.y) / 3 }, to, 6));
        at = to;
        break;
      }
      case "Z":
        row!.push((at = row![0]!));
    }
  }
  return out;
}

/** The ways between what hangs together, for a look nobody knows more of: from under the one down to the other. */
function plainly(scene: Scene, at: Arrangement): Spot[][] {
  const out: Spot[][] = [];
  for (const t of scene.things.values()) {
    const [own, up] = [at.boxes.get(t.id), t.under ? at.boxes.get(t.under) : undefined];
    if (!own || !up) continue;
    const x = own.x - 5;
    out.push([{ x: Math.min(Math.max(x, up.x), up.x + up.w), y: up.y + up.h }, { x, y: Math.max(up.y + up.h, up.y) }, { x, y: own.y + 23 }, { x: own.x, y: own.y + 23 }]);
  }
  return out;
}

/** Read once for each arrangement: a dozen places are looked for on the same one. */
const read = new WeakMap<Arrangement, Spot[][]>();
export function linesOn(look: Look, scene: Scene, at: Arrangement): Spot[][] {
  const had = read.get(at);
  if (had) return had;
  const lines = linesOf(look, scene, at);
  read.set(at, lines);
  return lines;
}
function linesOf(look: Look, scene: Scene, at: Arrangement): Spot[][] {
  if (look.id === "islands") return roadsOf(scene, at.boxes).flatMap((r) => rowsOf(r.d));
  if (look.id !== "branches") return plainly(scene, at);
  // the branches are counted from the middle of the ring
  const c = mid(at.heart);
  return drawn(scene, at)
    .flatMap((l) => [l.solid, l.loose, l.hairs, l.thin].flatMap(rowsOf))
    .map((row) => row.map((p) => ({ x: p.x + c.x, y: p.y + c.y })));
}

/** How large an area's name is drawn in the world at a zoom: it keeps its size on the screen when one is far away. */
const nameScale = (look: Look, z: number): number => Math.min(look.head.most, Math.max(look.head.least, z)) / z;
/** What part of its area's width a name has for its lines there. */
export const partAt = (look: Look, z: number): number => Math.min(1, 1 / nameScale(look, z));
export function namesOn(look: Look, scene: Scene, at: Arrangement, z: number): Box[] {
  return scene.areas.flatMap((a) => (at.areas.has(a.id) ? nameOn(look, a, at.areas.get(a.id)!, z) : []));
}
/** One of them. */
export function nameOn(look: Look, a: Area, place: AreaPlace, z: number): Box {
  const k = nameScale(look, z);
  const { w, h, dx, dy } = look.headSize(a, place.box.w * partAt(look, z));
  // the branches write a name on the left side towards the left
  const x = place.head.x + dx * k - (look.id === "branches" && place.side < 0 ? w * k : 0);
  return { x, y: place.head.y + dy * k, w: w * k, h: h * k };
}

const round = (b: Box): Spot[] => [b, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }, b];

/** Px of a land around its cards: the coast runs there. */
const COAST = 112;
/** From how far away all of a design is seen beside her question in a small window: names are at their largest there. */
const FARTHEST: View = { size: { w: 1280, h: 720 }, insets: { top: 0, right: 392, bottom: 44, left: 0 } };

/** The zoom at which one sees all of a design in a small window. */
export const farthest = (look: Look, at: Arrangement): number => Math.min(look.head.most, fit(at.bounds, FARTHEST, { over: OVER }).z);

/** The part of the world one sees then: what comes finds its place in it first, so that all of it is seen at once. */
export function inFront(look: Look, at: Arrangement): Box {
  const z = farthest(look, at);
  const { size, insets: i } = FARTHEST;
  const [w, h] = [(size.w - i.left - i.right - 24) / z, (size.h - i.top - i.bottom - 24) / z];
  const m = mid(at.bounds);
  return { x: m.x - w / 2, y: m.y - h / 2 - OVER / 2 / z, w, h };
}

/** Px the ground's own buttons take in its corner. */
export const CORNER: Size = { w: 344, h: 64 };
/** That corner in the world, as one sees it then: nothing comes to stand under it. */
export function cornerOf(look: Look, at: Arrangement): Box {
  const z = farthest(look, at);
  const front = inFront(look, at);
  return { x: front.x, y: front.y + front.h - CORNER.h / z, w: CORNER.w / z, h: CORNER.h / z };
}

/** All that stands and is drawn on the ground. `own`: areas what comes belongs to; of every other one all its ground is
 *  its own, also where nothing stands. `z`: for what keeps its place at this zoom only; without it for all of them. */
export function standing(look: Look, scene: Scene, at: Arrangement, own: ReadonlySet<string>, z?: number, more: readonly Box[] = []): Ground {
  const land = look.id === "islands" ? COAST : 0;
  const others = scene.areas.flatMap((a) => (own.has(a.id) || !at.areas.has(a.id) ? [] : [grow(at.areas.get(a.id)!.box, land)]));
  const names = namesOn(look, scene, at, z ?? farthest(look, at));
  // the coast of a land something may stand in runs somewhere between these two
  const coasts = land ? [...own].flatMap((id) => (at.areas.has(id) ? [0.45, 0.8].map((k) => round(grow(at.areas.get(id)!.box, land * k))) : [])) : [];
  return groundOf([...at.boxes.values(), at.heart, ...others, ...names, ...more], [...linesOn(look, scene, at), ...coasts]);
}

/** Only what may never be covered: cards, the middle and names. A word on its own plate may lie on a line where there is no
 *  other room left. */
export const covered = (look: Look, scene: Scene, at: Arrangement, z: number, more: readonly Box[]): Ground => groundOf([...at.boxes.values(), at.heart, ...namesOn(look, scene, at, z), ...more]);

/** A way from one box to another that runs over no name: the side it leaves from and how far it bends are tried, and where
 *  a name still lies in it, it stops before it and goes on behind it. */
export function wayTo(a: Box, b: Box, names: readonly Box[]): Spot[][] {
  const [p, q] = [mid(a), mid(b)];
  const [sx, sy] = [q.x >= p.x ? 1 : -1, q.y >= p.y ? 1 : -1];
  const level = { from: { x: p.x + (sx * a.w) / 2, y: p.y }, to: { x: q.x - (sx * b.w) / 2, y: q.y } };
  const upright = { from: { x: p.x, y: p.y + (sy * a.h) / 2 }, to: { x: q.x, y: q.y - (sy * b.h) / 2 } };
  const inName = (s: Spot) => names.some((n) => meet({ ...s, w: 0, h: 0 }, n, 8));
  let best: Spot[] = [];
  let least = Infinity;
  for (const bend of [0.45, 0.25, 0.7, 1])
    for (const way of ["level", "upright"] as const) {
      const { from, to } = way === "level" ? level : upright;
      const [dx, dy] = way === "level" ? [sx * Math.max(50, Math.abs(to.x - from.x) * bend), 0] : [0, sy * Math.max(50, Math.abs(to.y - from.y) * bend)];
      const row = curve(from, { x: from.x + dx, y: from.y + dy }, { x: to.x - dx, y: to.y - dy }, to, 48);
      // a side that turns away from where it goes makes a loop
      const back = way === "level" ? (to.x - from.x) * sx < 0 : (to.y - from.y) * sy < 0;
      const cost = row.filter(inName).length * 1e4 + (back ? 1e6 : 0) + row.reduce((n, s, i) => (i ? n + Math.hypot(s.x - row[i - 1]!.x, s.y - row[i - 1]!.y) : 0), 0);
      if (cost < least) [best, least] = [row, cost];
    }
  const out: Spot[][] = [[]];
  for (const s of best) {
    if (!inName(s)) out[out.length - 1]!.push(s);
    else if (out[out.length - 1]!.length) out.push([]);
  }
  return out.filter((r) => r.length > 1);
}
export const pathOf = (rows: readonly (readonly Spot[])[]): string => rows.map((r) => `M${r.map((s) => `${Math.round(s.x)} ${Math.round(s.y)}`).join("L")}`).join("");

/** Whether a box is in the free part of the window, all of it. */
export const inView = (c: Camera, v: View, b: Box): boolean => {
  const s = boxToScreen(c, v, b);
  return s.x >= v.insets.left && s.y >= v.insets.top && s.x + s.w <= v.size.w - v.insets.right && s.y + s.h <= v.size.h - v.insets.bottom;
};
