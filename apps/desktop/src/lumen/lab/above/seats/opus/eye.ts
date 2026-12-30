// The eye on the round tree: nearer, pushed and turned. The tree is round, so it can be turned like a wheel until a place stands
// where one reads, with the free side of the window beside it. The tree itself (`ringOf`, the circles, the curve) is the shared one.

import { NEAREST, outAt, type Frame, type Point, type Ring, type Seat } from "../../round";

/** `a` is how far the wheel is turned; the rest as in round.ts. */
export interface Eye {
  x: number;
  y: number;
  z: number;
  a: number;
}
export const ALL: Eye = { x: 0, y: 0, z: 1, a: 0 };
export const isAll = (e: Eye): boolean => Math.abs(e.z - 1) < 0.001 && Math.abs(e.x) < 0.5 && Math.abs(e.y) < 0.5 && Math.abs(e.a) < 0.001;

export const spotAt = (seat: Pick<Seat, "a" | "d">, deep: number, f: Frame, eye: Eye): Point => {
  const r = outAt(seat.d, deep) * f.r * eye.z;
  return { x: f.cx + eye.x + Math.cos(seat.a + eye.a) * r, y: f.cy + eye.y + Math.sin(seat.a + eye.a) * r };
};

/** What the tree takes of its circle, which is seldom all of it: one deep branch makes the circle large and leaves the rest empty. */
export function takes(ring: Ring): { l: number; r: number; t: number; b: number } {
  const box = { l: 0, r: 0, t: 0, b: 0 };
  for (const s of ring.seats.values()) {
    const out = outAt(s.d, ring.deep);
    const [x, y] = [Math.cos(s.a) * out, Math.sin(s.a) * out];
    box.l = Math.min(box.l, x);
    box.r = Math.max(box.r, x);
    box.t = Math.min(box.t, y);
    box.b = Math.max(box.b, y);
  }
  return box;
}
/** Where all of it stands: as large as this part of the window lets it, `aside` px left for the names at each side. */
export function frameOf(ring: Ring, room: { left: number; top: number; w: number; h: number }, aside: number, rim: number): Frame {
  const box = takes(ring);
  const [w, h] = [Math.max(0.6, box.r - box.l), Math.max(0.6, box.b - box.t)];
  const side = Math.min(aside, room.w * 0.24);
  const r = Math.max(40, Math.min((room.w - 2 * side) / w, (room.h - 2 * rim) / h));
  return { r, cx: room.left + room.w / 2 - ((box.l + box.r) / 2) * r, cy: room.top + room.h / 2 - ((box.t + box.b) / 2) * r };
}
/** The same sight from another frame: the window changed, the picture did not jump. */
export const seenFrom = (eye: Eye, was: Frame, now: Frame): Eye => ({ z: (eye.z * was.r) / now.r, x: was.cx + eye.x - now.cx, y: was.cy + eye.y - now.cy, a: eye.a });

/** Pushed no further than its rim: some of it is always in sight. */
export function held(eye: Eye, f: Frame): Eye {
  const most = f.r * eye.z;
  const keep = (n: number) => Math.min(most, Math.max(-most, n));
  return { ...eye, x: keep(eye.x), y: keep(eye.y) };
}
/** Nearer or further, with what is under the pointer staying there. */
export function nearer(eye: Eye, f: Frame, at: Point, by: number): Eye {
  const z = Math.min(NEAREST, Math.max(1, eye.z * by));
  const k = z / eye.z;
  return held({ a: eye.a, z, x: at.x - f.cx - (at.x - f.cx - eye.x) * k, y: at.y - f.cy - (at.y - f.cy - eye.y) * k }, f);
}
/** The same turn, reached the shorter way from here. */
export const shorter = (to: number, from: number): number => to - Math.round((to - from) / (Math.PI * 2)) * Math.PI * 2;

export interface Reading {
  /** Where these places come to stand: the tree ends at `x`, and they lie round the height `y`. */
  x: number;
  y: number;
  /** Px up and down it may take. */
  h: number;
  /** The tree ends towards the left: a language that reads from right to left. */
  left: boolean;
}
/** Px between two ends side by side from which one place is one place and no longer a line of them. */
const APART = 9;
/** Turned until these places lie level with the eye, and as near as they stay together and apart from their like. */
export function readAt(ring: Ring, ids: readonly string[], f: Frame, to: Reading, from: Eye, whole = false): Eye {
  const seats = ids.flatMap((id) => ring.seats.get(id) ?? []);
  if (!seats.length) return ALL;
  const [low, high] = whole ? [Math.min(...seats.map((s) => s.from)), Math.max(...seats.map((s) => s.to))] : [Math.min(...seats.map((s) => s.a)), Math.max(...seats.map((s) => s.a))];
  const mid = (low + high) / 2;
  const ends = Math.max(12, [...ring.seats.keys()].filter((id) => !ring.kids.get(id)?.length).length);
  const least = whole ? 1.7 : 1.45;
  const far = Math.max(...seats.map((s) => outAt(s.d, ring.deep)));
  const spread = 2 * Math.sin(Math.min(Math.PI, high - low) / 2) * (whole ? 1 : far);
  const most = spread > 0.001 ? to.h / spread / f.r : Infinity;
  const z = Math.max(least, Math.min(whole ? 7 : 2.8, most, whole ? Infinity : (APART * ends) / (Math.PI * 2) / f.r));
  // the tree ends where the words begin, measured only at the height of the words
  const r = f.r * z;
  let edge = 0.3;
  for (const s of ring.seats.values()) {
    const out = outAt(s.d, ring.deep);
    const off = s.a - mid;
    if (Math.cos(off) > 0 && Math.abs(Math.sin(off) * out * r) < to.h * 0.42) edge = Math.max(edge, Math.cos(off) * out);
  }
  return { z, a: shorter((to.left ? Math.PI : 0) - mid, from.a), x: to.x - f.cx + (to.left ? 1 : -1) * edge * r, y: to.y - f.cy };
}

/** A low window keeps what is pressed in fewer px, a high one lifts it towards the words. */
export const LOW = 480;
export const footOf = (h: number, letters: number): { high: number; lift: number } => ({ high: letters * (h < LOW ? 7.4 : 10), lift: 12 + Math.max(0, h - 620) * 0.3 });
/** So many reasons have room over it, three at most. */
export const fewIn = (h: number, insets: { top: number; bottom: number }, letters: number): number => {
  const foot = footOf(h, letters);
  return Math.min(3, Math.max(1, Math.floor((h - insets.top - insets.bottom - foot.high - foot.lift - 10) / (letters * 6.7))));
};

/** Words beside the places they are about: each as near to its place's height as those above and below it let it. */
export function stacked(ideal: readonly number[], high: readonly number[], top: number, bottom: number, gap: number): number[] {
  const out: number[] = [];
  ideal.forEach((y, i) => out.push(Math.max(y, i ? out[i - 1]! + high[i - 1]! + gap : top)));
  let end = bottom;
  for (let i = out.length - 1; i >= 0; i--) end = (out[i] = Math.min(out[i]!, end - high[i]!)) - gap;
  // more than there is room for begins at the top all the same
  const over = out.length ? top - out[0]! : 0;
  return over > 0 ? out.map((y) => y + over) : out;
}
