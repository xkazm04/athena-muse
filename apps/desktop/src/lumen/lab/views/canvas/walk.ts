// Going through what waits for the person, one after the other, on the ground: what to look at again, what does not go
// together, her drafts. The line under the design begins it. Here is what comes next and where one stands then; how a
// stop looks is Stops.tsx. Everything but the store is pure.

import { create } from "zustand";
import type { Lab } from "../../../../lib/contract";
import { around, fit, meet, mid, toWorld } from "../../../canvas/camera";
import type { Box, Camera, Size, Spot, View } from "../../../canvas/types";
import { NOT_READ, type Again } from "../again";
import type { ListOf } from "../names";

export type WalkOf = "again" | "clash" | "drafts";
export interface Walking {
  which: WalkOf | null;
  /** Counted up with every beginning: pressing the count again begins anew. */
  nth: number;
  /** Opens the list; set by the canvas that is there. */
  list: ((which: ListOf) => void) | null;
}
export const useWalking = create<Walking>()(() => ({ which: null, nth: 0, list: null }));

/** What the line under the design calls on the canvas: a walk, or the list for what has no walk. False when no canvas is
 *  there to walk on. */
export function walk(which: ListOf): void | false {
  const { list, nth } = useWalking.getState();
  if (!list) return false;
  if (which === "again" || which === "clash" || which === "drafts") useWalking.setState({ which, nth: nth + 1 });
  else list(which);
}
export const endWalk = (): void => useWalking.setState({ which: null });

export interface Stop {
  id: string;
  /** The points it is about: one, or both sides of a clash. */
  points: readonly string[];
  /** What it rests on that changed, or why the two do not fit. */
  about: readonly string[];
  why: string;
}

/** Everything that waits, in the order of the design; null while it is not known yet. */
export function stopsOf(which: WalkOf, lab: Lab, again: Again): Stop[] | null {
  switch (which) {
    case "again":
      return again === NOT_READ ? null : lab.points.filter((p) => again.has(p.id)).map((p) => ({ id: p.id, points: [p.id], about: again.get(p.id)!, why: "" }));
    case "clash":
      return lab.clashes.map((c) => ({ id: c.id, points: [c.a, c.b], about: [], why: c.why }));
    case "drafts":
      return lab.points.filter((p) => p.state === "draft").map((p) => ({ id: p.id, points: [p.id], about: [], why: "" }));
  }
}

/** The next one: first what the person's last step brought about, then the nearest to where one is. */
export function nextOf(stops: readonly Stop[], passed: ReadonlySet<string>, from: Spot, boxes: ReadonlyMap<string, Box>, caused: ReadonlySet<string>): Stop | null {
  const far = (s: Stop) => {
    const all = s.points.flatMap((id) => boxes.get(id) ?? []);
    const m = all.length ? mid(around(all)) : null;
    return m ? Math.hypot(m.x - from.x, m.y - from.y) : Infinity;
  };
  const rank = (s: Stop) => ([...s.about, ...s.points].some((id) => caused.has(id)) ? 0 : 1);
  return stops.filter((s) => !passed.has(s.id)).sort((a, b) => rank(a) - rank(b) || far(a) - far(b))[0] ?? null;
}

/** How near one goes to a stop, and further away where it needs it; px between it and its card, and to the window's edge. */
const NEAR = [0.8, 0.7, 0.6, 0.5, 0.42, 0.34, 0.28, 0.22, 0.17, 0.13, 0.1, 0.07];
const GAP = 18;
const EDGE = 16;

/** How many steps further away one goes so that the card hides one thing less, and how many at most for all of them; and
 *  one name less: whoever stands far away finds their way by the names. */
const HIDES = 2;
const AWAY = 6;
const NAMED = 5;
/** Px at the bottom that the ground's buttons take. */
const BAR = 56;

/** Where one stands to see all of `things` with a card of `size` px beside them, and the card's corner in the world, the one it has at the left on the screen: beside
 *  or under them where nothing else stands, else where it hides the least, and never over them. `others`: what stands there
 *  too, at a zoom, since names keep their size on the screen. */
export function standAt(things: readonly Box[], others: (z: number) => { things: readonly Box[]; names: readonly Box[] }, size: Size, view: View): { camera: Camera; card: Spot } {
  const own = around(things);
  const room = { w: view.size.w - view.insets.left - view.insets.right - 2 * EDGE, h: view.size.h - view.insets.top - view.insets.bottom - BAR - 2 * EDGE };
  let best: { cost: number; z: number; b: Box } | null = null;
  NEAR.forEach((z, i) => {
    if (best && best.cost <= i) return;
    const [w, h, gap] = [size.w / z, size.h / z, GAP / z];
    const all = others(z);
    // beside each of them, and beside all of them together
    for (const o of things.length > 1 ? [own, ...things] : things) {
      const m = mid(o);
      const [xs, ys] = [[o.x, o.x + o.w - w, m.x - w / 2], [o.y, o.y + o.h - h, m.y - h / 2]];
      const sides = [...ys.flatMap((y) => [{ x: o.x + o.w + gap, y }, { x: o.x - gap - w, y }]), ...xs.flatMap((x) => [{ x, y: o.y + o.h + gap }, { x, y: o.y - gap - h }])];
      for (const s of sides) {
        const b = { ...s, w, h };
        const both = around([own, b]);
        if (both.w * z > room.w || both.h * z > room.h || things.some((t) => meet(t, b, gap / 2))) continue;
        const under = (row: readonly Box[]) => row.filter((x) => meet(x, b)).length;
        const cost = i + Math.min(AWAY, HIDES * under(all.things)) + NAMED * under(all.names);
        if (!best || cost < best.cost) best = { cost, z, b };
      }
    }
  });
  const found = best as { z: number; b: Box } | null;
  if (found) {
    const c = mid(around([own, found.b]));
    return { camera: { x: c.x, y: c.y + BAR / 2 / found.z, z: found.z }, card: { x: found.b.x + (view.flip ? found.b.w : 0), y: found.b.y } };
  }
  // not even from far away: the card in a corner of the window, over whatever is there
  const camera = fit(own, view);
  return { camera, card: toWorld(camera, view, { x: view.insets.left + EDGE, y: view.insets.top + EDGE }) };
}
