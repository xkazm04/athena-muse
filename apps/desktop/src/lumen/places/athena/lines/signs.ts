// The four signs the line draws without being lifted (ADR 0228): a sun with a ray for each of the last days, a tree with a
// bough for each project, a head with a curl for what she knows, and a bow that is tied once more with each thing the two of
// them agreed on. Each begins and ends on the ground, at 0, and up is less. The same life is always the same drawing.

import type { At } from "./way";
import { through } from "./way";

/** The last days the sun has rays for. */
export const RAYS = 11;
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** It has come up over the ground this far: so much of its round is under where a half one would end. */
const RISEN = 0.62;
/** `did`: how much she did on each of the last days, the newest last. */
export function sun(w: number, h: number, did: readonly number[]): At[] {
  const cx = w / 2;
  const r = Math.min(w * 0.235, h * 0.32);
  const cy = -r * Math.sin(RISEN);
  const long = Math.min(w / 2 - r, h + cy - r);
  const most = Math.max(1, ...did);
  const n = did.length;
  const on = (a: number, far: number): At => [cx - Math.cos(a) * far, Math.min(0, cy - Math.sin(a) * far)];
  const out: At[] = [];
  const gap = (Math.PI + 2 * RISEN * 0.55) / n;
  for (let i = 0; i < n; i++) {
    const begins = -RISEN * 0.55 + gap * i;
    const a = begins + gap / 2;
    const tip = r + long * (0.24 + 0.76 * Math.sqrt(did[i]! / most));
    // along the sun to the ray, out to its point, and back beside it
    out.push(on(begins, r), on(a - gap * 0.2, r), on(a - gap * 0.13, r * 1.05), on(a - (gap * 0.1 * r) / tip, tip * 0.95), on(a, tip), on(a + (gap * 0.1 * r) / tip, tip * 0.95), on(a + gap * 0.13, r * 1.05), on(a + gap * 0.2, r));
  }
  const foot = r * Math.cos(RISEN);
  return through([[0, 0], [cx - foot - r * 0.5, 0], [cx - foot - r * 0.02, -r * 0.03], ...out, [cx + foot + r * 0.02, -r * 0.03], [cx + foot + r * 0.5, 0], [w, 0]]).map(([x, y]) => [x, Math.min(0, y)]);
}

/** From the ground up to a sign, and down from it: it never goes under the ground. */
const ground = (points: readonly At[]): At[] => through(points, true).map(([x, y]) => [x, Math.min(0, y)]);

/** Goes along a way in curls: `n` of them, outwards on its left, each as large as `size` says at its share of the way. */
function curls(way: readonly At[], n: number, size: (u: number) => number): At[] {
  const long: number[] = [0];
  for (let i = 1; i < way.length; i++) long.push(long[i - 1]! + Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]));
  const all = long.at(-1)!;
  const at = (s: number): [number, number, number, number] => {
    let k = 1;
    while (k < way.length - 1 && long[k]! < s) k++;
    const [a, b] = [way[k - 1]!, way[k]!];
    const far = long[k]! - long[k - 1]! || 1;
    const u = clamp((s - long[k - 1]!) / far, 0, 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / far, (b[1] - a[1]) / far];
  };
  const out: At[] = [];
  const steps = n * 26;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const [x, y, tx, ty] = at(u * all);
    const r = size(u);
    // it sets out at the foot of a curl, is highest half way, and turns back in a small loop at the next foot
    const a = u * n * TAU - Math.PI;
    const [along, up] = [Math.sin(a) * r, Math.cos(a) * r];
    // out is to the left of the way
    out.push([x + tx * along + ty * up, y + ty * along - tx * up]);
  }
  return out;
}

/** `kept`: how much she keeps for each project, those with most in the middle. */
export function tree(w: number, h: number, kept: readonly number[]): At[] {
  const cx = w / 2;
  const n = kept.length;
  const most = Math.max(1, ...kept);
  const r = Math.min(w * 0.27, h * 0.25);
  const cy = -h + r * 1.42;
  const trunk = Math.max(5, r * 0.17);
  const open = 0.32;
  const crown: At[] = [];
  for (let i = 0; i <= 60; i++) {
    const a = Math.PI / 2 + open + ((TAU - 2 * open) * i) / 60;
    crown.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94]);
  }
  const long = r * (TAU - 2 * open);
  const base = long / n / TAU;
  const lobes = curls(crown, n, (u) => {
    // from the middle of one bough to the middle of the next
    const k = clamp(u * n - 0.5, 0, n - 1);
    const a = Math.floor(k);
    const much = (i: number) => Math.sqrt((kept[Math.min(i, n - 1)] ?? 0) / most);
    return base * (1.45 + 0.85 * (much(a) + (much(a + 1) - much(a)) * (k - a))) * Math.min(1, u * n * 2, (1 - u) * n * 2);
  });
  const [first, last] = [lobes[0]!, lobes.at(-1)!];
  return [
    ...ground([[0, 0], [cx - trunk * 3.6, 0], [cx - trunk * 1.5, -h * 0.05], [cx - trunk * 0.9, -h * 0.2], [first[0], first[1]]]),
    ...lobes,
    ...ground([[last[0], last[1]], [cx + trunk * 0.9, -h * 0.2], [cx + trunk * 1.5, -h * 0.05], [cx + trunk * 3.6, 0], [w, 0]]),
  ];
}

/** A head from the side, looking to the left, in a box of 100 by 128: where a curve goes, and the two points that pull. */
const FACE_FROM: At = [27, 128];
const FACE: readonly (readonly [number, number, number, number, number, number])[] = [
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
  [18.2, 49.8, 16.2, 47, 17.4, 40],
];
const HAIR: typeof FACE = [
  [21, 20, 38, 9, 57, 9],
  [80, 9, 93, 27, 91, 47],
  [89.6, 62, 85, 72, 80, 84],
];
const NAPE: typeof FACE = [
  [79, 97, 85, 105, 97, 112],
  [106, 117, 113, 122, 118, 128],
];
function bezier(from: At, all: typeof FACE): At[] {
  const out: At[] = [from];
  let [x, y] = from;
  for (const [a, b, c, d, e, g] of all) {
    for (let k = 1; k <= 12; k++) {
      const u = k / 12;
      const v = 1 - u;
      out.push([v ** 3 * x + 3 * v * v * u * a + 3 * v * u * u * c + u ** 3 * e, v ** 3 * y + 3 * v * v * u * b + 3 * v * u * u * d + u ** 3 * g]);
    }
    [x, y] = [e, g];
  }
  return out;
}

/** `locks`: how many curls the hair has. */
export function head(w: number, h: number, locks: number): At[] {
  const by = Math.min(h / 126, w / 128);
  const [ox, oy] = [w / 2 - 62 * by, -128 * by];
  const on = (points: readonly At[]): At[] => points.map(([x, y]) => [ox + x * by, oy + y * by]);
  const face = bezier(FACE_FROM, FACE);
  const hair = bezier(face.at(-1)!, HAIR);
  const nape = bezier(hair.at(-1)!, NAPE);
  const curl = curls(hair, locks, (u) => (188 / locks / TAU) * 1.5 * Math.min(1, u * locks * 1.6, (1 - u) * locks * 1.6));
  const [front, back] = [on(face).slice(8), on(nape).slice(0, -7)];
  const [begin, end] = [front[0]!, back.at(-1)!];
  return [...ground([[0, 0], [begin[0] - 26 * by, 0], [begin[0] - 9 * by, -1.5 * by], begin]), ...front, ...on(curl), ...back, ...ground([end, [end[0] + 17 * by, 0], [w, 0]])];
}

/** `ties`: how often it is tied. */
export function bow(w: number, h: number, ties: number): At[] {
  const [cx, cy] = [w / 2, -h * 0.4];
  const wide = Math.min(w * 0.47, h * 0.72);
  const high = Math.min(h * 0.56, wide * 0.8);
  const loops: At[] = [];
  const steps = ties * 90;
  for (let i = 0; i <= steps; i++) {
    const t = (i / 90) * TAU;
    // each time a little smaller, and lying back like the ears of a bow
    const lap = Math.min(ties - 1e-6, i / 90);
    const size = 1 - (0.62 * lap) / Math.max(3, ties);
    const x = Math.sin(t) * wide * size;
    const y = Math.sin(t) * Math.cos(t) * high * size;
    loops.push([cx + x, cy - y - Math.abs(x) * 0.28]);
  }
  const foot = Math.min(w * 0.3, h * 0.4);
  return [
    ...ground([[0, 0], [cx - foot * 1.5, 0], [cx - foot * 0.62, cy * 0.42], [cx, cy]]),
    ...loops,
    ...ground([[cx, cy], [cx + foot * 0.62, cy * 0.42], [cx + foot * 1.5, 0], [w, 0]]),
  ];
}
