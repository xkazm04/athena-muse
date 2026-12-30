// Which places say their names on the tree, and where. Names come by families: what hangs on one place is named together
// or not at all, for one name out of five says nothing. While one place is read, only what it hangs on, what hangs on it and
// what the new thing touches are named. Pure: the letters' widths are asked for.

import type { Colors } from "./colors";
import type { Mark } from "./light";
import type { Box, Held, Tied } from "./paint";
import { within, type Grid, type Plan } from "./plan";
import { whoseOf, type Edges } from "./round";
import { toneOf } from "./paint";

export interface Label {
  id: string;
  text: string;
  /** Where it is tied to the tree, in the tree's own measure, and px from there. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** It ends there and reads towards the left. */
  left: boolean;
  w: number;
  px: number;
  bold: boolean;
  color: string;
  alpha: number;
}
export interface LabelAsk {
  plan: Plan;
  grid: Grid;
  held: Held;
  colors: Colors;
  hues: Readonly<Record<string, number>>;
  /** Px of a name's letters. */
  letters: number;
  /** Where words stand over the tree already, and px at each side where something else lies. */
  keep: readonly Box[];
  insets: Edges;
  /** The branches the light runs through. */
  beams: { has: (id: string) => boolean } | null;
  marks: ReadonlyMap<string, Mark> | null;
  focus: string | null;
  /** Where the light begins. */
  origin: string | null;
  lit: ReadonlyMap<string, string>;
  ties: readonly Tied[];
  over: string | null;
  /** Said whole: "Notes" alone is nobody's. */
  whole: (whose: string, name: string) => string;
  /** How wide this is, in letters' heights. */
  wide: (text: string, bold: boolean) => number;
}

/** From this nearness on places say their names; further away the areas do, round the ring. */
export const NAMES_FROM = 1.16;
/** Px beyond the window in which names are placed too: they are there when they come into sight. */
const BEYOND = 140;
/** Letters' heights a name may be long; what is longer is cut. */
const LONG = 21;

class Taken {
  private readonly cells = new Map<number, Box[]>();
  private each(b: Box, go: (key: number) => boolean | void): boolean {
    for (let x = Math.floor(b.x / 90); x <= Math.floor((b.x + b.w) / 90); x++) for (let y = Math.floor(b.y / 90); y <= Math.floor((b.y + b.h) / 90); y++) if (go((x + 500) * 1000 + y + 500)) return true;
    return false;
  }
  add(b: Box): void {
    this.each(b, (key) => {
      const cell = this.cells.get(key);
      if (cell) cell.push(b);
      else this.cells.set(key, [b]);
    });
  }
  hits(b: Box, gap = 6): boolean {
    return this.each(b, (key) => (this.cells.get(key) ?? []).some((o) => b.x < o.x + o.w + gap && o.x < b.x + b.w + gap && b.y < o.y + o.h && o.y < b.y + b.h));
  }
}

export function labelsOf(o: LabelAsk): Label[] {
  const { plan, held: v, colors } = o;
  const { ring } = plan;
  const taken = new Taken();
  for (const b of o.keep) taken.add(b);
  const out: Label[] = [];
  const named = new Set<number>();
  const tied = new Set(o.ties.map((t) => t.id));
  const cut = (text: string, bold: boolean): string => {
    if (o.wide(text, bold) <= LONG) return text;
    let n = text.length - 1;
    while (n > 8 && o.wide(`${text.slice(0, n).trimEnd()}…`, bold) > LONG) n -= 2;
    return `${text.slice(0, n).trimEnd()}…`;
  };
  const colorOf = (id: string, d: number): string => {
    const [mark, { state }] = [o.marks?.get(id), ring.places.get(id)!];
    if (mark === "clash" || mark === "again" || mark === "new") return toneOf(mark, colors);
    return state === "empty" ? colors.dim : state === "open" ? colors.you : d === 1 ? colors.name(o.hues[id] ?? 200) : colors.ink;
  };
  const boxOf = (l: Label): Box => {
    const [x, y] = [v.x + l.x * v.k + l.dx, v.y + l.y * v.k + l.dy];
    return { x: l.left ? x - l.w : x, y: y - l.px * 0.64, w: l.w, h: l.px * 1.28 };
  };
  /** Cut by the window's edge, or under the lab's own line, a name says nothing. */
  const split = (b: Box): boolean => {
    const [l, t, r, d] = [o.insets.left + 4, o.insets.top + 4, v.w - o.insets.right - 4, v.h - o.insets.bottom - 4];
    return b.x < v.w && b.x + b.w > 0 && b.y < v.h && b.y + b.h > 0 && (b.x < l || b.x + b.w > r || b.y < t || b.y + b.h > d);
  };
  /** A name beside its place, on the side away from the middle, or else on the other one. */
  const make = (i: number, alpha: number, how: { whose?: boolean; turn?: boolean; strong?: boolean; free?: boolean } = {}): Label | null => {
    const [id, d] = [plan.ids[i]!, plan.d[i]!];
    const whose = how.whose ? whoseOf(ring, id) : null;
    const name = ring.places.get(id)!.name;
    const bold = d < 3 || !!how.strong;
    const text = cut(whose ? o.whole(whose, name) : name, bold);
    const px = d < 1.5 ? o.letters * 1.35 : d < 2.5 || how.strong ? o.letters * 1.12 : o.letters;
    const mark = o.marks?.get(id);
    const gap = mark && mark !== "out" ? (mark === "clash" ? 17 : 13) : 9;
    const out = Math.cos(plan.a[i]!) < 0;
    // what goes on outwards has its branches there: its name stands a little over them where the light runs
    const lift = o.beams?.has(id) && ring.kids.has(id) ? -px * 0.72 : 0;
    for (const left of how.turn ? [out, !out] : [out]) {
      const label: Label = { id, text, x: plan.x[i]!, y: plan.y[i]!, dx: left ? -gap : gap, dy: lift, left, w: o.wide(text, bold) * px, px, bold, color: colorOf(id, d), alpha };
      if (how.free) return label;
      const box = boxOf(label);
      if (!split(box) && !taken.hits(box)) return label;
    }
    return null;
  };
  /** Over its place: the new thing has its own branches beside it. */
  const over = (i: number): Label | null => {
    const l = make(i, 1, { whose: true, strong: true, free: true })!;
    const left = !l.left;
    for (const dy of [-32, 32]) {
      const label: Label = { ...l, left, dx: left ? 16 : -16, dy };
      if (!taken.hits(boxOf(label))) return label;
    }
    return null;
  };
  const put = (l: Label | null, i: number): boolean => {
    if (!l) return false;
    taken.add(boxOf(l));
    named.add(i);
    out.push(l);
    return true;
  };
  const inside = (i: number, by = BEYOND) => {
    const [x, y] = [v.x + plan.x[i]! * v.k, v.y + plan.y[i]! * v.k];
    return x > -by && x < v.w + by && y > -by && y < v.h + by;
  };
  const one = (id: string | null | undefined, alpha: number, how?: Parameters<typeof make>[2]) => {
    const i = id ? plan.nth.get(id) : undefined;
    if (i !== undefined && plan.up[i]! >= 0 && !named.has(i) && inside(i)) put(make(i, alpha, how), i);
  };

  // nor on the middle, where all the light meets
  taken.add({ x: v.x - 6, y: v.y - 12, w: 12, h: 24 });
  const at = o.focus === null ? undefined : plan.nth.get(o.focus);
  if (at !== undefined) {
    // its own name stands in what is said of it, and nothing is written over its mark
    named.add(at);
    taken.add({ x: v.x + plan.x[at]! * v.k - 26, y: v.y + plan.y[at]! * v.k - 26, w: 52, h: 52 });
  }
  one(o.over === o.focus ? null : o.over, 1, { whose: true, turn: true, strong: true });
  // no name lies on a mark
  for (const [id, mark] of o.marks ?? []) {
    const i = plan.nth.get(id);
    const r = mark === "clash" ? 11 : 7;
    if (i !== undefined && inside(i)) taken.add({ x: v.x + plan.x[i]! * v.k - r + 6, y: v.y + plan.y[i]! * v.k - r, w: Math.max(1, 2 * r - 12), h: 2 * r });
  }
  if (o.marks) {
    // the new thing by name, and what it touches: what cannot stay first
    const order: Mark[] = ["clash", "new", "again", "changes", "helps"];
    const all = [...o.marks].filter(([, mark]) => mark !== "out");
    const from = o.origin === null ? undefined : plan.nth.get(o.origin);
    if (from !== undefined && !named.has(from) && inside(from) && ring.kids.has(o.origin!)) put(over(from), from);
    for (const kind of order) for (const [id, mark] of all) if (mark === kind) one(id, at === undefined ? 1 : kind === "clash" || kind === "new" ? 0.95 : 0.8, { whose: true, turn: kind !== "changes" && kind !== "helps", strong: kind === "clash" });
  }
  for (const id of o.lit.keys()) one(id, 1, { whose: true, turn: true });
  for (const id of tied) one(id, 1, { whose: true, turn: true });
  const quiet = o.lit.size > 0 || !!o.marks;

  /** Those that hang on one place, together where most of them find room, else none of them. */
  const family = (i: number, alpha: number): void => {
    const kids = (ring.kids.get(plan.ids[i]!) ?? []).map((id) => plan.nth.get(id)!).filter((k) => !named.has(k) && inside(k));
    if (!kids.length) return;
    const got: { l: Label; k: number }[] = [];
    const own = new Taken();
    for (const k of kids) {
      const l = make(k, alpha, { whose: !named.has(i) });
      if (!l || own.hits(boxOf(l))) continue;
      own.add(boxOf(l));
      got.push({ l, k });
    }
    if (got.length < kids.length * 0.7) return;
    for (const { l, k } of got) put(l, k);
  };
  if (at !== undefined) {
    for (let up = plan.up[at]!; up >= 0; up = plan.up[up]!) one(plan.ids[up], 0.9, { turn: true });
    family(at, 0.7);
    for (let i = 0; i < plan.ids.length; i++) if (plan.d[i]! < 1.5) one(plan.ids[i], 0.5, { turn: true });
    return out;
  }
  // from the middle outwards; an open one waits for the person, and says whose it is where its family is silent
  const rows: number[][] = [];
  const reach = BEYOND / v.k;
  within(plan, o.grid, -v.x / v.k - reach, -v.y / v.k - reach, (v.w - v.x) / v.k + reach, (v.h - v.y) / v.k + reach, (i) => void (rows[Math.round(plan.d[i]!)] ??= []).push(i));
  const dim = quiet ? 0.5 : 1;
  for (const i of [...(rows[1] ?? []), ...(rows[2] ?? [])]) if (!named.has(i)) put(make(i, dim, { turn: plan.d[i]! < 1.5 }), i);
  const parents = new Set<number>();
  for (const row of rows.slice(3)) for (const i of row ?? []) parents.add(plan.up[i]!);
  for (const i of parents) family(i, dim * 0.92);
  if (!quiet) for (const row of rows.slice(3)) for (const i of row ?? []) if (!named.has(i) && ring.places.get(plan.ids[i]!)!.state === "open") put(make(i, 0.95, { whose: true }), i);
  // so near that a few fill the window, whoever finds room says its name
  if (v.k > 1900) for (const row of rows.slice(3)) for (const i of row ?? []) if (!named.has(i)) put(make(i, dim * 0.8, { whose: true }), i);
  return out;
}

/** While all of it is seen: the larger branches by name outside of their own ends, as far as there is room beside the areas'. */
export function rimLabels(o: LabelAsk, ends: (id: string) => number): Label[] {
  const { plan, held: v, colors } = o;
  const { ring } = plan;
  const taken = new Taken();
  for (const b of o.keep) taken.add(b);
  const px = Math.max(13, o.letters * 0.94);
  const out: Label[] = [];
  // how far out the tree stands, by its angle: under that its branches run
  const rim = new Float64Array(240);
  const nth = (a: number) => ((Math.floor((a / (Math.PI * 2)) * 240) % 240) + 240) % 240;
  for (let i = 0; i < plan.ids.length; i++) for (const by of [-1, 0, 1]) rim[nth(plan.a[i]! + (by * Math.PI) / 120)] = Math.max(rim[nth(plan.a[i]! + (by * Math.PI) / 120)]!, plan.r[i]!);
  const over = (b: Box): boolean => {
    for (const x of [b.x, b.x + b.w / 4, b.x + b.w / 2, b.x + (b.w * 3) / 4, b.x + b.w])
      for (const y of [b.y, b.y + b.h]) {
        const [tx, ty] = [(x - v.x) / v.k, (y - v.y) / v.k];
        if (Math.hypot(tx, ty) < rim[nth(Math.atan2(ty, tx))]! + 2 / v.k) return true;
      }
    return false;
  };
  const all = plan.ids.flatMap((id) => (ring.seats.get(id)!.d === 2 && ends(id) > 2 ? [{ id, n: ends(id) }] : [])).sort((a, b) => b.n - a.n);
  for (const { id } of all) {
    const seat = ring.seats.get(id)!;
    const a = (seat.from + seat.to) / 2;
    let deep = 0;
    const down = (at: string): void => {
      deep = Math.max(deep, plan.r[plan.nth.get(at)!]!);
      for (const k of ring.kids.get(at) ?? []) down(k);
    };
    down(id);
    const left = Math.cos(a) < 0;
    const name = ring.places.get(id)!.name;
    const w = o.wide(name, false) * px;
    if (w > 190) continue;
    for (let far = 13; far <= 41; far += 7) {
      const label: Label = { id, text: name, x: Math.cos(a) * deep, y: Math.sin(a) * deep, dx: Math.cos(a) * far, dy: Math.sin(a) * far, left, w, px, bold: false, color: colors.name(o.hues[ring.areaOf.get(id) ?? ""] ?? 200), alpha: 0.72 };
      const x = v.x + label.x * v.k + label.dx - (left ? w : 0);
      const box = { x, y: v.y + label.y * v.k + label.dy - px * 0.64, w, h: px * 1.28 };
      if (x < o.insets.left + 8 || x + w > v.w - o.insets.right - 8 || box.y < o.insets.top + 4 || box.y + box.h > v.h - o.insets.bottom - 4 || taken.hits(box, 10)) continue;
      if (over(box)) continue;
      taken.add(box);
      out.push(label);
      break;
    }
  }
  return out;
}
