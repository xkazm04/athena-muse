// The day is round (ADR 0117): the oval around her is this day as a dial of twenty-four hours, noon above and
// midnight below, so the sun stands where it stands outside. It shows the twelve hours that were, as a line that is
// drawn, and the twelve that come, as a line that is not drawn yet. Between them is now. What happened and what comes
// has its place on it, and its words beside it: morning on the left, evening on the right, as the hours have it.
// Arithmetic only.

export interface Oval {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export const HOUR = 3_600_000;
/** So much of the time around now is on the dial, before it and after it. */
export const HALF = 12 * HOUR;

/** The hour of the day at a moment, 0 to 24, on this computer's clock. */
export function hourOf(at: number): number {
  const d = new Date(at);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/** Where an hour stands on the oval: 0 below, 6 on the left, 12 above, 18 on the right. `out`: px outside of it. */
export function onDial(o: Oval, hour: number, out = 0): [x: number, y: number] {
  const a = (hour / 24) * 2 * Math.PI;
  return [o.x - (o.rx + out) * Math.sin(a), o.y + (o.ry + out) * Math.cos(a)];
}

/** The way from one hour to another, clockwise as the day goes. */
export function arc(o: Oval, from: number, to: number): string {
  const [x1, y1] = onDial(o, from);
  const [x2, y2] = onDial(o, to);
  const span = (((to - from) % 24) + 24) % 24;
  const f = (v: number) => v.toFixed(1);
  return `M${f(x1)} ${f(y1)}A${f(o.rx)} ${f(o.ry)} 0 ${span > 12 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
}

/** Something with a place on the dial. */
export interface Placed<T> {
  of: T;
  side: "left" | "right";
  /** Its dot on the dial. */
  dot: [number, number];
  /** The height of its wire: its words stand on it. */
  y: number;
}

export interface Room {
  /** Neither words nor wires go above this, or below that. */
  top: number;
  bottom: number;
  /** How much height the words of one take. */
  high: number;
  /** At most so many on a side. */
  most: number;
}

const AIR = 10;

/**
 * Both sides, from top to bottom, with room between them. What does not fit is left out, the least important first
 * (`rank`: smaller is more important); the wires of what stays never cross, because the order of the words is the order
 * of the dots.
 */
export function place<T>(o: Oval, all: readonly { of: T; hour: number; rank: number }[], room: Room): { placed: Placed<T>[]; left: T[] } {
  const placed: Placed<T>[] = [];
  const left: T[] = [];
  const fits = Math.max(1, Math.min(room.most, Math.floor((room.bottom - room.top + AIR) / (room.high + AIR))));
  for (const side of ["left", "right"] as const) {
    const here = all.filter(({ hour }) => (hour < 12 ? "left" : "right") === side).sort((a, b) => a.rank - b.rank);
    left.push(...here.slice(fits).map((p) => p.of));
    const standing = here.slice(0, fits).map((p) => ({ of: p.of, side, dot: onDial(o, p.hour), y: 0 }));
    standing.sort((a, b) => a.dot[1] - b.dot[1]);
    // each would like to stand at the height of its dot
    let least = room.top;
    for (const s of standing) {
      s.y = Math.max(s.dot[1], least + room.high);
      least = s.y + AIR;
    }
    let most = room.bottom;
    for (const s of [...standing].reverse()) {
      s.y = Math.min(s.y, most);
      most = s.y - room.high - AIR;
    }
    placed.push(...standing);
  }
  return { placed, left };
}

/** So far from the dial the hours are written beside it, and so much height a clock takes, both ways. */
export const BESIDE = 18;
const CLOCK = 9;

/** Whether the clock can stand beside the place that is now: no words there, and no wire through it. */
export function roomForClock(o: Oval, hour: number, placed: readonly Placed<unknown>[], high: number): boolean {
  const y = onDial(o, hour, BESIDE)[1];
  const side = hour < 12 ? "left" : "right";
  return !placed.some((p) => p.side === side && y > Math.min(p.dot[1], p.y - high) - CLOCK && y < Math.max(p.dot[1], p.y) + CLOCK);
}

/** The wire from words to their dot: along under the words, then straight there. */
export function wire({ side, dot: [ex, ey], y }: Pick<Placed<unknown>, "side" | "dot" | "y">, from: number): string {
  const f = (v: number) => v.toFixed(1);
  const slope = Math.abs(ey - y);
  if (slope < 1.5) return `M${f(from)} ${f(y)}L${f(ex)} ${f(y)}`;
  const bend = Math.min(slope * 0.8, 46) * (side === "left" ? 1 : -1);
  return `M${f(from)} ${f(y)}L${f(ex - bend)} ${f(y)}L${f(ex)} ${f(ey)}`;
}
