// How the branches grow, pure. Each area is a bough that runs out from the middle, level as a horizon; what stands in
// the area hangs from it in columns, and what rests on a thing hangs from that thing: under it, or beside it when it is
// a large one or there is no more room below. One rule for all of it: a stem runs down at the inner side of a column, and
// a twig swings from it into each card. So every twig is short, has its own way, and none crosses another.

import { around, grow as wider } from "../../../../canvas/camera";
import type { Box } from "../../../../canvas/types";
import type { AreaPlace, Arrangement } from "../../look";
import type { Sizes } from "../../measure";
import type { Area, Scene } from "../../scene";

/** How a thing hangs on what it rests on: in a column under it, or in one beside it. `stem`: where the middle line of
 *  that column's stem runs, counted from the thing's own inner edge. */
export interface Limb {
  joint: "under" | "beside";
  stem: number;
}
export interface Grown extends Arrangement {
  limbs: ReadonlyMap<string, Limb>;
  /** Where each area's bough begins, at the end of its trunk. */
  boughs: ReadonlyMap<string, { x: number; y: number; side: 1 | -1 }>;
}

/** From a stem to the cards that hang on it, and from the inner edge of a card to the stem that runs down from it. */
export const SWING = 34;
export const INSET = 20;
/** Between two cards in a column, two branches in a column, a column and the next one's stem, a card and what stands beside it. */
const GAP = 22;
const BRANCH = 40;
const NEXT = 40;
const BESIDE = 84;
/** From where a bough lies level to its first stem. */
const START = 74;
/** From a bough to the cards under it, and between two areas. */
export const DROP = 74;
const APART = 130;
/** The ring in the middle: half its width and height. */
export const RING = { x: 560, y: 420 };

/** The name of an area on one line or two, as even as they can be: from far it is set large. */
export function headLines(name: string): string[] {
  if (name.length <= 17) return [name];
  let best: string[] = [name];
  let least = Infinity;
  for (let i = name.indexOf(" "); i > 0; i = name.indexOf(" ", i + 1)) {
    const two = [name.slice(0, i), name.slice(i + 1)];
    const longest = Math.max(two[0]!.length, two[1]!.length);
    if (longest < least) [least, best] = [longest, two];
  }
  return best;
}
/** The room a name takes in the world, seen from as far away as a large design is. */
export const HEAD = { letter: 74, line: 132, foot: 34 };
export const headRoom = (a: Area) => {
  const lines = headLines(a.name);
  return { w: Math.max(...lines.map((l) => l.length)) * HEAD.letter + 90, h: lines.length * HEAD.line + HEAD.foot };
};

interface Block {
  boxes: readonly [string, Box][];
  limbs: readonly [string, Limb][];
  w: number;
  h: number;
}
interface Column {
  x: number;
  y: number;
  w: number;
  joint: Limb["joint"];
}

export function growing(scene: Scene, sizes: Sizes) {
  const kidsOf = (id: string) => scene.hangs.get(id) ?? [];
  const large = new Map<string, boolean>();
  const isLarge = (id: string): boolean => {
    let l = large.get(id);
    if (l === undefined) large.set(id, (l = scene.things.get(id)!.tier === 0 || kidsOf(id).some(isLarge)));
    return l;
  };
  const known = new Map<string, Block>();

  /** Fills columns with what hangs on one, each no deeper than `deep` as far as that can be. `stack`: large ones go
   *  under, where there is room, and not only beside. */
  const fill = (kids: readonly string[], own: { w: number; h: number; under: number } | null, deep: number, stack: boolean): Block => {
    const boxes: [string, Box][] = [];
    const limbs: [string, Limb][] = [];
    const columns: Column[] = [];
    let under = own ? own.under : 0;
    let [wide, high] = [own?.w ?? 0, own?.h ?? 0];
    for (const id of kids) {
      const big = isLarge(id);
      let to: Column | null = null;
      let block: Block | null = null;
      for (const c of columns) {
        if (big && c.joint === "under" && !stack) continue;
        const one = shape(id, Math.max(0, deep - c.y), stack);
        // under a column there is only as much room as it is wide, when another stands next to it
        const next = columns.filter((o) => o.joint === c.joint && o.x > c.x).reduce((m, o) => Math.min(m, o.x), Infinity);
        if (c.y + one.h > deep || c.x + one.w > next - NEXT) continue;
        if (!to || c.y < to.y - 1) [to, block] = [c, one];
      }
      if (!to && own && under > 0 && (!big || stack)) {
        const mine = columns.filter((c) => c.joint === "under");
        const x = mine.length ? Math.max(...mine.map((c) => c.x + c.w)) + NEXT + SWING - INSET : INSET + SWING;
        const y = own.h + GAP + 8;
        const one = shape(id, Math.max(0, deep - y), stack);
        const beside = columns.some((c) => c.joint === "beside");
        // its stem has to come out of the card
        if (y + one.h <= deep && x - SWING <= own.w - INSET && (!beside || x + one.w <= own.w + BESIDE - SWING)) {
          under--;
          to = { x, y, w: 0, joint: "under" };
          block = one;
          columns.push(to);
        }
      }
      if (!to) {
        const x = columns.length || own ? Math.max(own?.w ?? 0, ...columns.map((c) => c.x + c.w)) + (columns.some((c) => c.joint === "beside") || !own ? NEXT + SWING : BESIDE) : START + SWING;
        to = { x, y: 0, w: 0, joint: "beside" };
        block = shape(id, deep, stack);
        columns.push(to);
      }
      const b = block!;
      for (const [k, o] of b.boxes) boxes.push([k, { ...o, x: o.x + to.x, y: o.y + to.y }]);
      limbs.push(...b.limbs.filter(([k]) => k !== id), [id, { joint: to.joint, stem: -SWING }]);
      to.w = Math.max(to.w, b.w);
      wide = Math.max(wide, to.x + to.w);
      high = Math.max(high, to.y + b.h);
      to.y += b.h + (kidsOf(id).length ? BRANCH : GAP);
    }
    return { boxes, limbs, w: wide, h: high };
  };

  /** A thing with all that hangs on it, its inner top corner at 0, 0. */
  const shape = (id: string, deep: number, stack: boolean): Block => {
    const kids = kidsOf(id);
    const s = sizes.get(id)!;
    const own: Block = { boxes: [[id, { x: 0, y: 0, w: s.w, h: s.h }]], limbs: [[id, { joint: "under", stem: -SWING }]], w: s.w, h: s.h };
    if (!kids.length) return own;
    const step = Math.round(deep / 60) * 60;
    const key = `${id}:${step}:${stack}`;
    let b = known.get(key);
    if (!b) {
      const rest = fill(kids, { w: s.w, h: s.h, under: scene.things.get(id)!.tier === 0 ? 2 : 1 }, step, stack);
      b = { boxes: [...own.boxes, ...rest.boxes], limbs: [...own.limbs, ...rest.limbs], w: rest.w, h: rest.h };
      known.set(key, b);
    }
    return b;
  };

  /** The shapes of an area worth having, from the longest and lowest to the shortest and deepest. */
  return (area: Area): Block[] => {
    const head = headRoom(area);
    const all: Block[] = [];
    for (let deep = 200; deep <= 2900; deep += 60)
      for (const stack of [false, true]) {
        const b = fill(kidsOf(area.id), null, deep, stack);
        all.push({ ...b, w: Math.max(b.w, head.w), h: b.h + head.h + DROP });
      }
    all.sort((a, b) => a.h - b.h || a.w - b.w);
    const out: Block[] = [];
    for (const b of all) if (!out.length || b.w < out[out.length - 1]!.w - 1) out.push(b);
    return out;
  };
}

interface Row {
  area: Area;
  block: Block;
  x: number;
  y: number;
}
/** Where a bough begins: beside the ring, or over and under it nearer to the middle, with a way left for the trunks that
 *  pass on to the rows further out. */
const BY_RING = RING.x + 330;
const FIRST = 330;
const PASS = 170;

/** A size as the nearest of 4, 8, 16, 32: only so much of it decides on which side an area stands. */
const roughly = (n: number) => 2 ** Math.round(Math.log2(n));

export function arrange(scene: Scene, sizes: Sizes, window = { w: 1344, h: 804 }): Grown {
  const { areas } = scene;
  const shapesOf = growing(scene, sizes);
  const shapes = new Map(areas.map((a) => [a.id, shapesOf(a)]));
  const side = (list: readonly Area[], wide: number): { rows: Row[]; h: number; w: number } => {
    let rows: Row[] = list.map((area) => ({ area, block: shapes.get(area.id)![0]!, x: BY_RING, y: 0 }));
    let h = 0;
    for (let round = 0; round < 5; round++) {
      rows = rows.map((r) => ({ ...r, block: shapes.get(r.area.id)!.find((b) => r.x + b.w <= wide) ?? shapes.get(r.area.id)!.slice(-1)[0]! }));
      h = rows.reduce((n, r) => n + r.block.h + APART, -APART);
      let y = -h / 2;
      for (const r of rows) {
        r.y = y;
        y += r.block.h + APART;
      }
      const over = rows.filter((r) => r.y + r.block.h < -RING.y - 60).length;
      const below = rows.filter((r) => r.y > RING.y + 60).length;
      rows.forEach((r, i) => (r.x = i < over ? FIRST + i * PASS : i >= rows.length - below ? FIRST + (rows.length - 1 - i) * PASS : BY_RING));
    }
    return { rows, h, w: Math.max(0, ...rows.map((r) => r.x + r.block.w)) };
  };
  // The areas stand in the order they came, down the right side and down the left one. Which side each is on follows from
  // roughly how much is in it, and not from the sizes of cards: one more decision hardly ever sends an area across.
  const n = areas.length;
  const load = areas.map((a) => roughly(a.things.length + 2));
  const all = 2 ** n - 1;
  const total = load.reduce((m, l) => m + l, 0);
  let [mask, least] = [Math.min(1, all), Infinity];
  for (let one = 1; one <= all; one += 2) {
    let [own, rows, turns] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      if ((one >> i) & 1) [own, rows] = [own + load[i]!, rows + 1];
      if (i && ((one >> i) & 1) === ((one >> (i - 1)) & 1)) turns++;
    }
    const cost = Math.abs(2 * own - total) / total + 0.12 * Math.max(0, Math.abs(2 * rows - n) - 1) + 0.004 * turns;
    if (cost < least - 1e-9) [mask, least] = [one, cost];
  }
  // how wide the whole is follows from where all of it can be seen from nearest, with the middle in the middle
  let pick: { right: ReturnType<typeof side>; left: ReturnType<typeof side>; z: number } | null = null;
  for (let wide = 1700; wide <= 5600; wide += 100) {
    const right = side(areas.filter((_, i) => (mask >> i) & 1), wide);
    const left = side(areas.filter((_, i) => !((mask >> i) & 1)), wide);
    const z = Math.min(window.w / (right.w + left.w + 0.4 * Math.abs(right.w - left.w)), window.h / Math.max(right.h, left.h, 2.3 * RING.y));
    if (!pick || z > pick.z * 1.01) pick = { right, left, z };
  }
  const boxes = new Map<string, Box>();
  const limbs = new Map<string, Limb>();
  const places = new Map<string, AreaPlace>();
  const boughs = new Map<string, { x: number; y: number; side: 1 | -1 }>();
  for (const s of [1, -1] as const)
    for (const { area, block, x, y } of (s > 0 ? pick?.right : pick?.left)?.rows ?? []) {
      const line = y + headRoom(area).h;
      for (const [id, b] of block.boxes) boxes.set(id, { ...b, x: s > 0 ? x + b.x : -x - b.x - b.w, y: line + DROP + b.y });
      for (const [id, l] of block.limbs) limbs.set(id, l);
      boughs.set(area.id, { x: s * x, y: line, side: s });
      places.set(area.id, { box: { x: s > 0 ? x : -x - block.w, y, w: block.w, h: block.h }, head: { x: s * x, y: line - HEAD.foot }, side: s });
    }
  const heart: Box = { x: -RING.x, y: -RING.y, w: 2 * RING.x, h: 2 * RING.y };
  let whole = around([heart, ...[...places.values()].map((p) => p.box)]);
  // what belongs to no area stands in a row under all of it
  const loose = [...scene.things.values()].filter((t) => !boxes.has(t.id));
  let x = -loose.reduce((w, t) => w + sizes.get(t.id)!.w + GAP, -GAP) / 2;
  for (const t of loose) {
    const s = sizes.get(t.id)!;
    boxes.set(t.id, { x, y: whole.y + whole.h + APART, w: s.w, h: s.h });
    x += s.w + GAP;
  }
  whole = around([whole, ...boxes.values()]);
  return { boxes, limbs, boughs, areas: places, heart, bounds: wider(whole, 20) };
}
