// Every project is a chain of hills (ADR 0117): its days from left to right, as high as was done there on a day. The
// one that was used last is in front, those nobody has touched for a month are asleep and lie flat at the horizon.
// This is the arithmetic of it: where each chain stands, how high it is, and which part of its crest is seen from here.
// The ground draws the hills themselves (land.ts), the page only their crests (Far.tsx).

const DAY = 86_400_000;
/** Untouched for so long, with nothing that waits and nothing that comes, a project is asleep. */
export const ASLEEP = 28 * DAY;

export interface Field {
  /** Px of the window: where the days begin and end, and between which heights the chains stand. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Chain {
  /** The height of every day, 0 to 1. */
  high: readonly number[];
  /** Px of the window: where it stands, and how much room it has over that. */
  y: number;
  room: number;
  /** Where it began, as a share of the days that are shown; 0: before them. */
  began: number;
}

/** A row wants no more room than this, however few there are, and is not to be read with less. */
const MOST = 84;
const LEAST = 21;
/** The row in front has so many times the room of the one at the back. */
const DEPTH = 1.75;
/** A hill reaches so far down before its chain, and so far up behind it, in shares of the room. */
export const FRONT = 0.46;
const BACK = 0.3;
/** The busiest day of all is so many times as high as its chain has room. */
export const TALL = 1.3;

const sharesOf = (n: number) => Array.from({ length: n }, (_, i) => DEPTH ** (n === 1 ? 1 : i / (n - 1)));
const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);

/** How many chains can stand in a field and still be told apart. */
export function mostIn(field: Field, most = 12): number {
  const room = field.bottom - field.top;
  let n = most;
  while (n > 1 && room / sum(sharesOf(n)) < LEAST) n--;
  return n;
}

/** Where each row stands and how much room it has, from the back to the front. */
export function rowsIn(n: number, field: Field): { y: number; room: number }[] {
  if (!n) return [];
  const shares = sharesOf(n);
  const whole = sum(shares);
  const all = field.bottom - field.top;
  const room = Math.min(all, (MOST * whole) / shares[n - 1]!);
  let y = field.top + (all - room) * 0.4;
  return shares.map((s) => {
    const has = (s / whole) * room;
    y += has;
    return { y, room: has };
  });
}

// ---------- the days ----------

/** How many days are shown: from the day all this began, so many days ago, at least two weeks and at most what is told. */
export const spanOf = (ago: number, most: number): number => Math.min(most, Math.max(14, ago + 3));

/** Twice as much is not twice as high. */
const weight = (n: number) => Math.log1p(n);
/** A day reaches into the ones beside it. */
const SOFT = [0.4, 0.24, 0.06] as const;

/** `days`: `[days before until, how much]`. `busiest`: the most of one day, over all of them. */
export function heightsOf(days: readonly (readonly number[])[], span: number, busiest: number): number[] {
  const raw = new Array<number>(span).fill(0);
  for (const [ago, n] of days) if (ago! < span && ago! >= 0) raw[span - 1 - ago!] = weight(n!) / weight(busiest);
  return raw.map((_, i) => Math.min(1, SOFT.reduce((all, share, k) => all + share * ((raw[i - k] ?? 0) + (k ? (raw[i + k] ?? 0) : 0)), 0)));
}

/** At least six: one single thing on one day is no mountain. */
export const busiestOf = (all: readonly (readonly (readonly number[])[])[]): number => Math.max(6, ...all.flatMap((days) => days.map(([, n]) => n!)));

/** Where a day stands: 0 is the first, `span - 1` today. */
export const dayAt = (field: Field, i: number, span: number): number => field.left + ((field.right - field.left) * i) / (span - 1);

/** The height between two days: smooth, and never under the ground. */
export function between(high: readonly number[], at: number): number {
  const i = Math.floor(at);
  const k = at - i;
  const h = (j: number) => high[Math.max(0, Math.min(high.length - 1, j))]!;
  const [a, b, c, d] = [h(i - 1), h(i), h(i + 1), h(i + 2)];
  return Math.max(0, 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k));
}

/** A day reaches into the ones beside it, but not into the time before there was anything. */
const RISES = 0.6;

/** How high a chain is at the day `at`, 0 to 1. */
export function highAt({ high, began }: Pick<Chain, "high" | "began">, at: number): number {
  const k = began > 0 ? Math.max(0, Math.min(1, 1 + (at - began * (high.length - 1)) / RISES)) : 1;
  return Math.min(1, between(high, at)) * k * k * (3 - 2 * k);
}

// ---------- the hills ----------

/** A high hill has a wide foot. */
const foot = (share: number) => 0.3 + 0.7 * Math.sqrt(share);
/** How high it is on the way down: 1 on the crest, 0 at the foot. */
const slope = (d: number) => (d >= 1 ? 0 : (1 - d * d) ** 2);

/** Folds of the slopes, 0 to 1: nothing is told by them, but without them it is a graph and no land. `x` in px. */
const fold = (x: number, y: number) => 0.5 + 0.22 * Math.sin(x * 0.115 + y) + 0.17 * Math.sin(x * 0.243 + y * 2.3) + 0.11 * Math.sin(x * 0.051 + y * 1.7);

/**
 * One cut through a chain, at the day `at` and the place `x` (px): how high it is at a place `z` of the ground (px of
 * the window, as if it were flat).
 */
export function cutOf(chain: Chain, at: number, x: number): { from: number; to: number; high: (z: number) => number } | null {
  const { y, room } = chain;
  const share = highAt(chain, at);
  const h = share * room * TALL;
  if (h < 0.25) return null;
  const [back, front] = [room * BACK * foot(share), room * FRONT * foot(share) * (0.62 + 0.5 * fold(x, y))];
  return { from: y - back, to: y + front, high: (z) => h * slope(z < y ? (y - z) / back : (z - y) / front) };
}

const f = (v: number) => v.toFixed(1);

/** Lower than this, in px, nothing was done there: it is the ground. */
const LOW = 0.9;

/**
 * What is seen of every chain from here: its crest, and its ground where nothing was done, each as a path. What a hill
 * in front hides is left out, and so is the time before it began. `chains` from the back to the front.
 */
export function crestsOf(chains: readonly Chain[], field: Field, step = 2): { crest: string; ground: string }[] {
  const n = Math.ceil((field.right - field.left) / step);
  const paths = chains.map(() => ({ crest: "", ground: "" }));
  const drawn = chains.map<"crest" | "ground" | null>(() => null);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(field.right, field.left + i * step);
    const share = (x - field.left) / (field.right - field.left);
    let sky = Infinity;
    for (let c = chains.length - 1; c >= 0; c--) {
      const chain = chains[c]!;
      const h = highAt(chain, share * (chain.high.length - 1)) * chain.room * TALL;
      const top = chain.y - h;
      const kind = top > sky - 0.5 || (h < LOW && share < chain.began) ? null : h < LOW ? "ground" : "crest";
      // where one becomes the other they share a point, so there is no gap
      if (kind) paths[c]![kind] += `${drawn[c] === kind ? "L" : "M"}${f(x)} ${f(top)}`;
      if (drawn[c] && kind && drawn[c] !== kind) paths[c]![drawn[c]!] += `L${f(x)} ${f(top)}`;
      drawn[c] = kind;
      sky = Math.min(sky, top);
    }
  }
  return paths;
}
