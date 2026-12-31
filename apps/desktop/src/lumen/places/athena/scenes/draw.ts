// What the four pictures of Athena's page are drawn by (ADR 0228): a range of months, a garden of projects, a head full of
// lights and two threads that are one. Arithmetic over what she has; the same life is always the same picture.

import { some } from "../../../her/motifs";
import { type Day, dayAfter, noonOf } from "../model";

export type At = readonly [x: number, y: number];

const f = (v: number) => v.toFixed(1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A line that goes through these points as a hand would draw it. */
export function curve(points: readonly At[]): string {
  const [first] = points;
  if (!first) return "";
  let d = `M${f(first[0])} ${f(first[1])}`;
  for (let i = 1; i < points.length; i++) {
    const [p, a, b, n] = [points[Math.max(0, i - 2)]!, points[i - 1]!, points[i]!, points[Math.min(points.length - 1, i + 1)]!];
    d += `C${f(a[0] + (b[0] - p[0]) / 6)} ${f(a[1] + (b[1] - p[1]) / 6)} ${f(b[0] - (n[0] - a[0]) / 6)} ${f(b[1] - (n[1] - a[1]) / 6)} ${f(b[0])} ${f(b[1])}`;
  }
  return d;
}

// ---------- the range: a ridge for each month ----------

export interface Month {
  /** 2026-12 */
  key: string;
  /** What she did on each day of it. */
  did: number[];
  /** The days she wrote a page about, from 0. */
  pages: number[];
}

/** The last so many months, the oldest first, up to the one of `today`. */
export function monthsOf(days: ReadonlyMap<string, Day>, today: string, most: number): Month[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: most }, (_, i) => {
    const at = new Date(y, m - 1 - (most - 1 - i), 1, 12);
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`;
    const long = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
    const of = Array.from({ length: long }, (_, d) => days.get(`${key}-${String(d + 1).padStart(2, "0")}`));
    return { key, did: of.map((d) => d?.did ?? 0), pages: of.flatMap((d, k) => (d?.page ? [k] : [])) };
  });
}

/** A hill for what lies on single days: each day leans on the ones beside it. */
export function hills(did: readonly number[], reach = 1.6): number[] {
  return did.map((_, i) => {
    let [sum, all] = [0, 0];
    for (let k = Math.max(0, i - 5); k <= Math.min(did.length - 1, i + 5); k++) {
      const by = Math.exp(-((k - i) ** 2) / (2 * reach * reach));
      sum += did[k]! * by;
      all += by;
    }
    return sum / all;
  });
}

export interface Ridge {
  key: string;
  line: string;
  body: string;
  lights: At[];
  /** 0 is the farthest, 1 the nearest. */
  near: number;
}
export function rangeOf(months: readonly Month[], today: string, w: number, h: number): { ridges: Ridge[]; now: At } {
  const all = months.map((m) => hills(m.did));
  const most = Math.max(1, ...all.flat());
  const last = Math.max(1, months.length - 1);
  let now: At = [w, h];
  const ridges = months.map((m, i) => {
    const near = i / last;
    const foot = h * (0.56 + 0.36 * near ** 1.2);
    const high = h * (0.36 + 0.1 * near);
    // a quiet month has hills too: half of its height is by its own fullest day
    const own = Math.max(1, ...all[i]!);
    const x = (day: number) => w * (-0.02 + (0.99 * day) / (m.did.length - 1));
    // the land itself, which is there without her, and on it what she did
    const land = (u: number) => 0.5 + 0.3 * Math.sin(u * (4.2 + 2 * some(i, 61)) + 7 * some(i, 62)) + 0.2 * Math.sin(u * 11 + 9 * some(i, 63));
    const y = (day: number) => foot - high * (0.42 * land(day / 30) + 0.03 * some(day + 1, i + 3) + 0.27 * (all[i]![day]! / most + all[i]![day]! / own));
    const points = m.did.map((_, day): At => [x(day), y(day)]);
    if (i === last) now = points[Math.min(points.length - 1, Number(today.slice(8)) - 1)]!;
    const line = curve([...points, [w * 1.03, points.at(-1)![1] + high * 0.12]]);
    return { key: m.key, line, body: `${line}V${f(h + 40)}H${f(x(0))}Z`, lights: m.pages.map((day) => points[day]!), near };
  });
  return { ridges, now };
}

// ---------- the garden: a plant for each project ----------

export interface Plant {
  id: string;
  stems: string;
  leaves: string;
  /** A light for each thing she keeps for it, as far as there is room for them. */
  lights: At[];
  bare: boolean;
}
const LEAF_MOST = 9;
/** More than so many plants are a thicket; the ones with less are shoots then too. */
const PLANTS = 11;
const leafAt = (x: number, y: number, turn: number, size: number): string => {
  const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
  const p = (u: number, v: number) => `${f(x + u * c - v * s)} ${f(y + u * s + v * c)}`;
  return `M${p(0, 0)}C${p(0.25, -0.3)} ${p(0.75, -0.24)} ${p(1, 0)}C${p(0.7, 0.16)} ${p(0.3, 0.14)} ${p(0, 0)}Z`;
};

/** Where she keeps nothing at all, the ground has something on it all the same. */
const GRASS = Array.from({ length: 11 }, (_, i) => ({ id: `grass${i}`, n: 0 }));
/** So many stand side by side: the ones with most in the middle, and the ones with nothing yet are shoots between them. */
export function gardenOf(projects: readonly { id: string; n: number }[], w: number, ground: number, high: number): Plant[] {
  const kept = projects.filter((p) => p.n).sort((a, b) => b.n - a.n);
  const full = kept.slice(0, PLANTS);
  const none = [...kept.slice(PLANTS), ...projects.filter((p) => !p.n)].slice(0, 26);
  const bare = full.length || none.length > GRASS.length ? none : GRASS;
  const most = Math.max(1, ...full.map((p) => p.n));
  const wide = w / (full.length + 1);
  const plants = full.map(({ id, n }, i): Plant => {
    // from the middle outwards, once to this side and once to the other
    const slot = (full.length - 1) / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    const x = wide * (slot + 1) + (some(i, 21) - 0.5) * wide * 0.3;
    const tall = high * (0.44 + 0.5 * Math.sqrt(n / most) - 0.2 * some(i, 5));
    const lean = (some(i, 8) - 0.5) * tall * 0.34;
    const on = (u: number): At => [x + lean * u * u, ground - tall * u];
    const lights: At[] = [on(1)];
    let stems = curve([on(0), on(0.35), on(0.7), on(1)]);
    let leaves = "";
    // the more plants there are, the fewer lights has each: they are told apart
    const arms = Math.min(n, Math.round(13 - Math.max(0, full.length - 5) * 0.75), Math.ceil(3 + (10 * n) / most)) - 1;
    for (let k = 0; k < arms; k++) {
      const u = 0.42 + (0.5 * (k + 0.5)) / arms;
      const side = k % 2 ? 1 : -1;
      const far = Math.min(wide * 0.62, tall * 0.34) * (1.1 - 0.5 * u) * (0.8 + 0.4 * some(k, i + 30));
      const [ax, ay] = on(u);
      const end: At = [ax + side * far, ay - tall * (0.1 + 0.1 * some(k, i + 40))];
      stems += `M${f(ax)} ${f(ay)}Q${f(ax + side * far * 0.7)} ${f(ay)} ${f(end[0])} ${f(end[1])}`;
      lights.push(end);
    }
    const pairs = 3 + Math.floor(some(i, 12) * 3);
    for (let k = 0; k < Math.min(pairs, LEAF_MOST); k++) {
      const [lx, ly] = on(0.12 + (0.56 * k) / pairs);
      const size = tall * 0.17 * (1 - (0.45 * k) / pairs);
      leaves += leafAt(lx, ly, k % 2 ? -0.62 : Math.PI + 0.62, size);
    }
    return { id, stems, leaves, lights, bare: false };
  });
  const shoots = bare.map(({ id }, i): Plant => {
    const x = w * ((i + 0.3 + 0.4 * some(i, 51)) / Math.max(1, bare.length));
    const tall = high * ((full.length ? 0.05 : 0.09) + 0.06 * some(i, 52));
    return { id, stems: `M${f(x)} ${f(ground)}q${f(tall * 0.1)} ${f(-tall * 0.6)} 0 ${f(-tall)}`, leaves: leafAt(x, ground - tall, -0.7, tall * 0.7) + leafAt(x, ground - tall, Math.PI + 0.7, tall * 0.6), lights: [], bare: true };
  });
  return [...shoots, ...plants];
}

// ---------- the head: a light for each thing she knows ----------

/** A head from the side, looking to the left, in a box of 100 by 128: where a curve goes, and the two points that pull. */
const HEAD_FROM: At = [27, 128];
const HEAD: readonly (readonly [number, number, number, number, number, number])[] = [
  [35, 121, 41, 116, 41, 107],
  [41, 102, 36, 101.5, 30, 102],
  [24, 102.4, 20.4, 100, 20.6, 95],
  [20.7, 92.4, 21.6, 90.6, 20, 88.8],
  [18.2, 87.4, 17.4, 86.2, 18.4, 84.2],
  [19, 82.8, 18.6, 82, 17.6, 81],
  [16.4, 79.6, 16.8, 77.4, 18.8, 75.2],
  [19.6, 74, 19.2, 73, 17.6, 72.6],
  [13.4, 72, 9.8, 70.8, 10.4, 68],
  [11.4, 64, 16.2, 58.6, 17.6, 53],
  [18.2, 49.8, 16.2, 47, 16.8, 41],
  [18.6, 20, 36, 7, 58, 7],
  [82, 7, 96, 26, 94, 47],
  [92.6, 63, 85, 73, 82, 85],
  [79.6, 97, 85, 105, 97, 112],
  [106, 117, 113, 122, 118, 128],
];
export const headPath = (x: number, y: number, by: number): string => {
  const p = (u: number, v: number) => `${f(x + u * by)} ${f(y + v * by)}`;
  return `M${p(...HEAD_FROM)}${HEAD.map(([a, b, c, d, e, g]) => `C${p(a, b)} ${p(c, d)} ${p(e, g)}`).join("")}`;
};
/** The same as corners, to be asked what lies in it. */
export const HEAD_ROUND: readonly At[] = (() => {
  const round: At[] = [HEAD_FROM];
  let [x, y] = HEAD_FROM;
  for (const [a, b, c, d, e, g] of HEAD) {
    for (let k = 1; k <= 8; k++) {
      const u = k / 8;
      const v = 1 - u;
      round.push([v ** 3 * x + 3 * v * v * u * a + 3 * v * u * u * c + u ** 3 * e, v ** 3 * y + 3 * v * v * u * b + 3 * v * u * u * d + u ** 3 * g]);
    }
    [x, y] = [e, g];
  }
  return round;
})();
export function inside([x, y]: At, round: readonly At[]): boolean {
  let is = false;
  for (let i = 0, j = round.length - 1; i < round.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [round[i]!, round[j]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) is = !is;
  }
  return is;
}

/** So many places in the head at most; the first ones are where one would look first. */
export const HEAD_MOST = 150;
/** Places in the head, each as far from the others as there is room. They are always the same, so what she knew yesterday is
 *  where it was. */
export const HEAD_PLACES: readonly At[] = (() => {
  const TRIED = 4000;
  const places: At[] = [];
  const edge = (p: At) => Math.min(...HEAD_ROUND.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
  for (let i = 0; places.length < HEAD_MOST && i < TRIED; i++) {
    const p: At = [10 + 100 * some(i, 71), 6 + 118 * some(i, 72)];
    // wide apart at first, and closer once there is no room left for that
    const apart = 3.4 + 10.6 * (1 - i / TRIED) ** 3;
    // most of them are where one thinks
    if (p[1] > 66 && some(i, 73) < 0.5) continue;
    if (inside(p, HEAD_ROUND) && edge(p) > 3 && places.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > apart)) places.push(p);
  }
  return places;
})();
/** Each is joined to the one before it that is nearest, so they are one figure however many there are. */
export function joinsOf(places: readonly At[]): [At, At][] {
  return places.slice(1).flatMap((p, i): [At, At][] => {
    const near = [...places.slice(0, i + 1)].sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]));
    return i % 4 === 3 && near[1] ? [[p, near[0]!], [p, near[1]]] : [[p, near[0]!]];
  });
}

// ---------- two threads that are one ----------

export interface Braid {
  /** In the order they are laid down: what comes later lies over what came before. */
  lays: { whose: "hers" | "yours"; hairs: string[]; over: string }[];
  knots: At[];
}
/** Two bands of hairs that come from apart and cross as often as `turns`; they lie over each other in turn. `begins`: where
 *  they have met, as a share of the way. */
export function braidOf(w: number, h: number, turns: number, begins = 0.2, hairs = 9): Braid {
  const mid = h * 0.5;
  // from here on they are one: before it they come from two sides
  const swing = (u: number) => {
    const open = clamp(1 - u / begins, 0, 1);
    return h * (0.15 + 0.3 * open * open);
  };
  const turnAt = (u: number) => Math.PI * (0.5 + Math.max(0, u - begins * 0.5) * (turns / (1 - begins * 0.5)));
  const y = (whose: 1 | -1, u: number, k: number) => {
    const spread = ((k - (hairs - 1) / 2) / hairs) * h * (0.13 + 0.22 * clamp(1 - u / begins, 0, 1) ** 2);
    const a = turnAt(u);
    // turned to the side a band is narrow
    return mid + whose * (swing(u) * Math.sin(a)) + spread * (0.3 + 0.7 * Math.abs(Math.sin(a)));
  };
  const x = (u: number) => w * (-0.03 + 1.06 * u);
  const crossing = (n: number) => begins * 0.5 + ((n + 0.5) * (1 - begins * 0.5)) / turns;
  const line = (whose: 1 | -1, from: number, to: number, k: number) => {
    const steps = Math.max(6, Math.round((to - from) * 60));
    return curve(Array.from({ length: steps + 1 }, (_, i): At => [x(from + ((to - from) * i) / steps), y(whose, from + ((to - from) * i) / steps, k)]));
  };
  const lays: Braid["lays"] = [];
  const knots: At[] = [];
  const cuts = [0, ...Array.from({ length: turns - 1 }, (_, n) => (crossing(n) + crossing(n + 1)) / 2), 1];
  for (let n = 0; n < cuts.length - 1; n++) {
    const [from, to] = [cuts[n]!, cuts[n + 1]!];
    for (const over of [false, true]) {
      const hers = (n % 2 === 0) === over;
      const way = hers ? -1 : 1;
      lays.push({
        whose: hers ? "hers" : "yours",
        hairs: Array.from({ length: hairs }, (_, k) => line(way, from, to, k)),
        over: over ? line(way, Math.max(from, crossing(n) - 0.03), Math.min(to, crossing(n) + 0.03), (hairs - 1) / 2) : "",
      });
    }
    knots.push([x(crossing(n)), mid]);
  }
  return { lays, knots };
}

/** The Monday of a day's week. */
export const weekOf = (key: string): string => dayAfter(key, -((new Date(noonOf(key)).getDay() + 6) % 7));
