// Where everything stands on the atlas. Each area is a land: its decisions stand below what they rest on, in columns, with
// free lanes between them for the roads. The lands then share the sheet by halves, in the order the design has them,
// around the open water that carries its name. Pure, and nothing settles by itself: every step picks from a few whole answers.

import type { Box, Size, Spot } from "../../../../canvas/types";
import type { AreaPlace, Arrangement, Steps } from "../../look";
import type { Sizes } from "../../measure";
import type { Area, Scene } from "../../scene";

/** Px of a card's width, of the lane left of what stands below something, and between two columns. */
export const CARD = 304;
export const LANE = 34;
const COLUMN = 26;
/** A decision much stands on takes two columns. */
export const CITY = 2 * (LANE + CARD) + COLUMN;
/** Px between two under one, between one and what stands below it, and between two that stand for themselves. */
export const ROW = 24;
export const LEVEL = 40;
const APART = 58;
/** Px a city keeps for the line that says how many rest on it. */
export const BEARS = 40;
/** Px of land around its cards. */
export const SHORE = 104;
/** Px of water between two lands, at least. */
const CHANNEL = 150;
export const STEPS: Steps = { gap: ROW, into: LANE, level: LEVEL, beside: APART, below: 26, apart: 2 * SHORE + 40 };
/** The open water in the middle. */
export const HEART: Size = { w: 1240, h: 870 };
/** Of that, how high the ring around the name is; what the person began with stands under it. */
export const RING = 700;
/** The whole is this much wider than high, as a window is. */
const ASPECT = 1.66;

/** An area's name in px of the world. It grows with its land, as on a chart, until half the size: from there on it is
 *  large enough and keeps its size on the screen, and so it does from very far away. */
export const nameSize = (a: Area): number => (a.things.length > 11 ? 152 : 122);
export const NAME_LEAST = 0.17;
export const NAME_MOST = 0.5;
/** Ems a letter of a heading takes, well reckoned. */
const LETTER = 0.58;
/** Letters' room for how many stand in it. */
const COUNTED = 2.2;
/** How narrow and how wide a land may be for its height, while it has a choice. */
const SHAPE = [0.62, 2.1] as const;

/** An area's name on one line or two, as even as its words allow. */
export function nameLines(a: Area): string[] {
  const words = a.name.split(/\s+/);
  if (words.length < 2 || a.name.length < 9) return [a.name];
  let best = [a.name];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    if (best.length === 1 || Math.max(...two.map((l) => l.length)) < Math.max(...best.map((l) => l.length))) best = two;
  }
  return best;
}
export const nameBox = (a: Area, lines: number): Size => {
  const own = lines === 1 ? [a.name] : nameLines(a);
  // the last line also carries how many stand in it
  return { w: Math.max(...own.map((l, i) => l.length + (i === own.length - 1 ? COUNTED : 0))) * LETTER * nameSize(a), h: own.length * nameSize(a) * 1.04 };
};

/** On how many lines a name stands over a land this wide. */
export const linesIn = (a: Area, width: number): number => (nameLines(a).length < 2 || nameBox(a, 1).w <= Math.max(width, nameBox(a, 2).w) + 1 ? 1 : 2);

interface Block extends Size {
  boxes: readonly (readonly [string, Box])[];
}
const moved = (b: Block, dx: number, dy: number) => b.boxes.map(([id, x]) => [id, { ...x, x: x.x + dx, y: x.y + dy }] as const);

/** Cuts a row of heights into `k` runs, in their order, so that the highest run is as low as it can be. */
function runs(heights: readonly number[], k: number, gap: number): number[][] {
  const n = heights.length;
  const best: { most: number; cut: number }[][] = [];
  const upTo = [0];
  for (const h of heights) upTo.push(upTo[upTo.length - 1]! + h + gap);
  const sum = (i: number, j: number) => (j > i ? upTo[j]! - upTo[i]! - gap : 0);
  for (let c = 1; c <= k; c++) {
    best[c] = [];
    for (let j = 0; j <= n; j++) {
      if (c === 1) {
        best[c]![j] = { most: sum(0, j), cut: 0 };
        continue;
      }
      let found = { most: Infinity, cut: 0 };
      for (let i = 0; i <= j; i++) {
        const most = Math.max(best[c - 1]![i]!.most, sum(i, j));
        if (most < found.most - 0.5) found = { most, cut: i };
      }
      best[c]![j] = found;
    }
  }
  const out: number[][] = [];
  for (let c = k, j = n; c >= 1; c--) {
    const { cut } = best[c]![j]!;
    out.unshift(Array.from({ length: j - cut }, (_, i) => cut + i));
    j = cut;
  }
  return out.filter((r) => r.length);
}

/** Lays out what stands in one area, for any width. */
function layer(scene: Scene, sizes: Sizes) {
  const known = new Map<string, Block | null>();
  // a city says how many rest on it, on a line of its own
  const sizeOf = (id: string): Size => {
    const { w, h } = sizes.get(id)!;
    return { w, h: scene.things.get(id)!.tier === 0 ? h + BEARS : h };
  };
  /** `ids` in `width`: the heavy ones each over the whole width first, the others in columns below. */
  const spread = (ids: readonly string[], width: number, gap: number, lane: number, bands = 4): Block | null => {
    if (!ids.length) return { w: 0, h: 0, boxes: [] };
    let best: Block | null = null;
    // or the heavy ones in a column of their own, as broad as they need, and the others beside them. Under something
    // the others then stand in plain columns, so that the road to each still has its lane
    if (bands)
      for (let first = 1; first <= Math.min(4, ids.length - 1); first++)
        for (let broad = CITY + lane; broad <= CITY + 3 * (CARD + lane) && broad + CARD + lane + (lane ? COLUMN : APART) <= width; broad += CARD + LANE + COLUMN) {
          const stack = ids.slice(0, first).map((id) => block(id, broad - lane));
          if (stack.some((b) => !b)) continue;
          const boxes: (readonly [string, Box])[] = [];
          let [y, w] = [0, 0];
          for (const b of stack) {
            boxes.push(...moved(b!, lane, y));
            y += b!.h + gap;
            w = Math.max(w, b!.w + lane);
          }
          if (best && y - gap >= best.h - 1) continue;
          const x = w + (lane ? COLUMN : APART);
          const beside = spread(ids.slice(first), width - x, gap, lane, lane ? 0 : bands - 1);
          if (!beside) continue;
          const h = Math.max(y - gap, beside.h);
          if (!best || h < best.h - 1) best = { w: x + beside.w, h, boxes: [...boxes, ...moved(beside, x, 0)] };
        }
    for (let wide = 0; wide <= Math.min(bands, ids.length); wide++) {
      const boxes: (readonly [string, Box])[] = [];
      let [y, w, fits] = [0, 0, true];
      for (const id of ids.slice(0, wide)) {
        const b = block(id, width - lane);
        if (!b) {
          fits = false;
          break;
        }
        boxes.push(...moved(b, lane, y));
        y += b.h + gap;
        w = Math.max(w, b.w + lane);
      }
      if (!fits) continue;
      const rest = ids.slice(wide);
      if (!rest.length) {
        if (!best || y - gap < best.h - 1) best = { w, h: y - gap, boxes };
        continue;
      }
      // a column is as wide as a card or as a city
      for (let k = 1; k * (lane + CARD) + (k - 1) * (lane ? COLUMN : APART) <= width + 0.5; k++) {
        const between = lane ? COLUMN : APART;
        const each = (width - (k - 1) * between) / k - lane;
        const all = rest.map((id) => block(id, each));
        if (all.some((b) => !b) || k > rest.length) break;
        const cols = runs(all.map((b) => b!.h), k, gap);
        const h = Math.max(...cols.map((c) => c.reduce((s, i) => s + all[i]!.h, 0) + gap * (c.length - 1)));
        if (best && y + h >= best.h - 1) continue;
        const own = [...boxes];
        let right = w;
        const stood: Box[] = [];
        for (const col of cols) {
          let at = y;
          const row: (readonly [string, Box])[] = [];
          for (const i of col) {
            row.push(...moved(all[i]!, lane, at));
            at += all[i]!.h + gap;
          }
          // as near to the columns before it as each row allows, its lane included
          let x = 0;
          for (const [, b] of row) for (const s of stood) if (b.y < s.y + s.h + gap && s.y < b.y + b.h + gap) x = Math.max(x, s.x + s.w + between);
          if (stood.length) x = Math.max(x, stood[stood.length - 1]!.x + between);
          for (const [id, b] of row) {
            const there = { ...b, x: b.x + x };
            own.push([id, there]);
            stood.push(there);
            right = Math.max(right, there.x + there.w);
          }
        }
        best = { w: right, h: y + h, boxes: own };
      }
    }
    return best;
  };
  const block = (id: string, width: number): Block | null => {
    const key = `${id}|${Math.round(width)}`;
    const was = known.get(key);
    if (was !== undefined) return was;
    const own = sizeOf(id);
    const under = own.w <= width + 0.5 ? spread(scene.hangs.get(id) ?? [], width, ROW, LANE) : null;
    const made: Block | null = under && { w: Math.max(own.w, under.w), h: own.h + (under.h ? LEVEL + under.h : 0), boxes: [[id, { x: 0, y: 0, ...own }], ...moved(under, 0, own.h + LEVEL)] };
    known.set(key, made);
    return made;
  };
  return (ids: readonly string[], width: number) => spread(ids, width, APART, 0);
}

/** How many shapes of a part are tried at most. */
const SHAPES = 20;
const STEP = 24;

/** The sheet begins with the first area, unless another beginning saves more than this part of it. */
const TURNED = 0.12;

interface Land extends Size {
  block: Block;
  head: Size;
}
/** The shapes a land can take, from narrow to wide, none both wider and higher than another. */
function landsOf(area: Area, scene: Scene, lay: ReturnType<typeof layer>): Land[] {
  const all: Land[] = [];
  const top = scene.hangs.get(area.id) ?? [];
  for (let width = CARD; width <= 3400; width += 170) {
    const block = lay(top, width);
    if (!block) continue;
    const lines = linesIn(area, block.w);
    const head = nameBox(area, lines);
    all.push({ w: Math.max(block.w, head.w) + 2 * SHORE + CHANNEL, h: head.h + 34 + block.h + 2 * SHORE + CHANNEL, block, head });
  }
  const well = all.filter((l) => l.w / l.h >= SHAPE[0] && l.w / l.h <= SHAPE[1] && l.block.w >= 0.72 * l.head.w);
  return least(well.length ? well : all);
}
function least<T extends Size>(all: T[]): T[] {
  const out: T[] = [];
  for (const s of [...all].sort((a, b) => a.w - b.w || a.h - b.h)) if (!out.length || s.h < out[out.length - 1]!.h - 1) out.push(s);
  return out;
}

/** A part of the sheet: a land, the middle, or two parts beside or below each other. */
type Part = Size & ({ of: number } | { a: Part; b: Part; beside: boolean });
const EMPTY: Part = { w: 0, h: 0, of: -1 };
const join = (a: Part, b: Part, beside: boolean): Part => (!a.w ? b : !b.w ? a : beside ? { w: a.w + b.w, h: Math.max(a.h, b.h), a, b, beside } : { w: Math.max(a.w, b.w), h: a.h + b.h, a, b, beside });

export function arrange(scene: Scene, sizes: Sizes): Arrangement {
  const lay = layer(scene, sizes);
  const areas = scene.areas;
  const n = areas.length;
  const lands = areas.map((a) => landsOf(a, scene, lay));
  const loose = [...scene.things.values()].filter((t) => !t.area).map((t) => t.id);

  // every way to share a sheet between neighbours of the row, kept while no other is both narrower and lower. The row
  // closes to a ring, so that it may begin with any area
  const parts: Part[][][] = Array.from({ length: 2 * n + 1 }, (_, i) => {
    const own: Part[][] = [];
    own[i] = [EMPTY];
    return own;
  });
  for (let size = 1; size <= n; size++)
    for (let i = 0; i + size <= 2 * n; i++) {
      const j = i + size;
      if (i >= n) {
        parts[i]![j] = parts[i - n]![j - n]!;
        continue;
      }
      // the lowest for each width, in steps: thousands are tried and a few dozen kept
      const by: Part[] = [];
      const lower = (w: number, h: number) => {
        const was = by[Math.floor(w / STEP)];
        return !was || h < was.h - 0.5;
      };
      const keep = (p: Part) => void (by[Math.floor(p.w / STEP)] = p);
      if (size === 1) for (const l of lands[i]!) if (lower(l.w, l.h)) keep({ w: l.w, h: l.h, of: i });
      for (let m = i + 1; m < j; m++)
        for (const a of parts[i]![m]!)
          for (const b of (m < n ? parts[m]![j] : parts[m - n]![j - n])!) {
            if (lower(a.w + b.w, Math.max(a.h, b.h))) keep(join(a, b, true));
            if (lower(Math.max(a.w, b.w), a.h + b.h)) keep(join(a, b, false));
          }
      const kept = least(by.filter(Boolean));
      parts[i]![j] = kept.length <= SHAPES ? kept : Array.from({ length: SHAPES }, (_, k) => kept[Math.round((k * (kept.length - 1)) / (SHAPES - 1))]!);
    }

  // the middle has lands on all four sides: two bands across and two flanks, or two flanks high and two beside the middle
  const heart: Part = { ...HEART, w: HEART.w + CHANNEL, h: HEART.h + CHANNEL, of: n };
  let best: { cost: number; part: Part } | null = null;
  const narrow = (list: readonly Part[], w: number) => {
    for (let i = list.length - 1; i >= 0; i--) if (list[i]!.w <= w) return list[i]!;
    return undefined;
  };
  const low = (list: readonly Part[], h: number) => list.find((p) => p.h <= h);
  // no sheet is narrower than what stands on it
  const whole = Math.sqrt(ASPECT * lands.reduce((sum, l) => sum + Math.min(...l.map((s) => s.w * s.h)), heart.w * heart.h));
  const costs = (w: number, h: number, off: number, o: number) => Math.max(w / ASPECT, h) * (o ? 1 + TURNED : 1) + 0.22 * off;
  const better = (cost: number) => !best || cost < best.cost - 1;
  for (let o = 0; o < Math.max(1, n); o++)
  for (let i = o; i <= o + n; i++)
    for (let j = i; j <= o + n; j++)
      for (let k = j; k <= o + n; k++) {
        // on all four sides of the middle when there are enough, else on both of a pair or on neither
        if ((i < j) !== (j < k) || (i === j && n > 4) || (n > 5 && (i === o || k === o + n))) continue;
        for (let r = Math.floor(whole / 200) * 200; r <= whole * 1.5; r += 200) {
          const [top, bottom] = [narrow(parts[o]![i]!, r), narrow(parts[k]![o + n]!, r)];
          if (top && bottom && better(costs(top.w, top.h + bottom.h + heart.h, 0, o))) {
            let mid: { h: number; l: Part; e: Part; off: number } | null = null;
            for (const l of parts[i]![j]!) {
              const e = narrow(parts[j]![k]!, r - l.w - heart.w);
              if (!e) continue;
              const h = Math.max(l.h, heart.h, e.h);
              const off = Math.abs(l.w - e.w);
              if (!mid || h + 0.3 * off < mid.h + 0.3 * mid.off) mid = { h, l, e, off };
            }
            if (mid) {
              const w = Math.max(top.w, bottom.w, mid.l.w + heart.w + mid.e.w);
              const cost = costs(w, top.h + mid.h + bottom.h, Math.abs(top.h - bottom.h) + mid.off, o);
              if (better(cost)) best = { cost, part: join(join(top, join(join(mid.l, heart, true), mid.e, true), false), bottom, false) };
            }
          }
          const h = r / ASPECT;
          const [left, right] = [low(parts[o]![i]!, h), low(parts[k]![o + n]!, h)];
          if (left && right && better(costs(left.w + right.w + heart.w, 0, 0, o))) {
            let mid: { w: number; u: Part; d: Part; off: number } | null = null;
            for (const u of parts[i]![j]!) {
              const d = low(parts[j]![k]!, h - u.h - heart.h);
              if (!d) continue;
              const w = Math.max(u.w, heart.w, d.w);
              const off = Math.abs(u.h - d.h);
              if (!mid || w + 0.3 * off < mid.w + 0.3 * mid.off) mid = { w, u, d, off };
            }
            if (mid) {
              const cost = costs(left.w + mid.w + right.w, Math.max(left.h, right.h, mid.u.h + heart.h + mid.d.h), Math.abs(left.w - right.w) + mid.off, o);
              if (better(cost)) best = { cost, part: join(join(left, join(join(mid.u, heart, false), mid.d, false), true), right, true) };
            }
          }
        }
      }

  // what is left over goes to the water between, evenly
  const boxes = new Map<string, Box>();
  const places = new Map<string, AreaPlace>();
  let middle: Box = { x: 0, y: 0, ...HEART };
  const put = (p: Part, r: Box): void => {
    if ("a" in p) {
      const { a, b } = p;
      if (p.beside) {
        const more = r.w - a.w - b.w;
        const cut = a.w + (more * a.w) / (a.w + b.w);
        put(a, { ...r, w: cut });
        put(b, { ...r, x: r.x + cut, w: r.w - cut });
      } else {
        const more = r.h - a.h - b.h;
        const cut = a.h + (more * a.h) / (a.h + b.h);
        put(a, { ...r, h: cut });
        put(b, { ...r, y: r.y + cut, h: r.h - cut });
      }
      return;
    }
    if (p.of < 0) return;
    if (p.of === n) {
      middle = { x: Math.round(r.x + (r.w - HEART.w) / 2), y: Math.round(r.y + (r.h - HEART.h) / 2), ...HEART };
      return;
    }
    // the shape that fills its part best
    const fits = lands[p.of]!.filter((l) => l.w <= r.w + 1 && l.h <= r.h + 1);
    const land = fits.sort((a, b) => Math.abs(a.w / a.h - r.w / r.h) - Math.abs(b.w / b.h - r.w / r.h))[0] ?? lands[p.of]!.find((l) => l.w === p.w)!;
    const area = areas[p.of]!;
    const w = Math.max(land.block.w, land.head.w);
    const h = land.head.h + 34 + land.block.h;
    const at: Spot = { x: Math.round(r.x + (r.w - w) / 2), y: Math.round(r.y + (r.h - h) / 2) };
    const y = at.y + land.head.h + 34;
    for (const [id, b] of land.block.boxes) boxes.set(id, { ...b, x: Math.round(b.x + at.x), y: Math.round(b.y + y) });
    places.set(area.id, { box: { ...at, w, h }, head: { x: at.x, y: y - 26 }, side: 0 });
  };
  const sheet = (best as { cost: number; part: Part } | null)?.part ?? heart;
  put(sheet, { x: 0, y: 0, w: sheet.w, h: sheet.h });
  // a thought that belongs nowhere yet drifts under the name
  let y = middle.y + middle.h + 40;
  for (const id of loose) {
    const s = sizes.get(id)!;
    boxes.set(id, { x: middle.x + (middle.w - s.w) / 2, y, ...s });
    y += s.h + ROW;
  }
  // the edge of the sheet lies where the last line of depth ends
  let [l, t, rr, bb] = [middle.x, middle.y, middle.x + middle.w, middle.y + middle.h];
  for (const b of [...boxes.values(), ...[...places.values()].map((p) => p.box)]) [l, t, rr, bb] = [Math.min(l, b.x), Math.min(t, b.y), Math.max(rr, b.x + b.w), Math.max(bb, b.y + b.h)];
  const edge = SHORE + 20;
  return { boxes, areas: places, heart: middle, bounds: { x: l - edge, y: t - edge, w: rr - l + 2 * edge, h: bb - t + 2 * edge } };
}
