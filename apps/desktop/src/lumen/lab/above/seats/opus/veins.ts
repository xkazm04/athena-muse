// The branches of the page: from the band to every area, along its columns, to every name; and the way a light takes along them
// from one place to another. Points only; draw.ts rounds their corners. Pure.

import { TYPE } from "./lay";
import { HEAD_OF, type Out, type Scene } from "./settle";

export type Line = readonly (readonly [number, number])[];
export interface Vein {
  line: Line;
  /** The area whose colour it has. */
  area: number;
  wide: number;
}
export interface End {
  x: number;
  y: number;
  col: number;
}

const OUT = 11;
export const edgeOf = (s: Scene, band: number, low: boolean): number => s.laid.high / 2 + (low ? band / 2 : -band / 2);
const railOf = (s: Scene, band: number, low: boolean): number => (low ? edgeOf(s, band, true) + HEAD_OF(s.laid) - 4 : HEAD_OF(s.laid) - 6);
const middleOf = (level: number, k: number): number => (level === 0 ? 1 : (TYPE[level as 1 | 2].line * k) / 2);

/** Where the branch to a place ends, and in which column it stands. */
export function endOf(s: Scene, i: number, colOf: ReadonlyMap<number, number>): End | null {
  const spot = s.spots[i];
  const col = colOf.get(i);
  if (!spot || col === undefined || spot.level === 3) return null;
  return { x: spot.x - 5, y: spot.y + middleOf(spot.level, s.laid.letters.scale), col };
}
export const endOfOut = (s: Scene, o: Out): End => ({ x: o.x - 5, y: o.y + middleOf(o.level, s.laid.letters.scale), col: o.col });

/** Which column every place stands in. */
export function columnsOf(s: Scene): Map<number, number> {
  const at = new Map<number, number>();
  s.laid.cols.forEach((c, n) => c.rows.forEach((r) => r.ids.forEach((i) => at.set(i, n))));
  return at;
}

export function veinsOf(s: Scene, band: number, areaOf: (i: number) => number, upOf: (i: number) => number, colOf: ReadonlyMap<number, number>, sizeOf: (i: number) => number): Vein[] {
  const out: Vein[] = [];
  const { laid } = s;
  const k = laid.letters.scale;
  const o = OUT * k;
  for (const r of laid.regions) {
    const headless = !r.words.length;
    const edge = edgeOf(s, band, r.low);
    const rail = headless ? edge : railOf(s, band, r.low);
    const area = (c: number): number => areaOf(laid.cols[c]!.rows[0]?.ids[0] ?? r.root);
    const last = (c: number): number => {
      let y = 0;
      for (const row of laid.cols[c]!.rows) if (row.level === 2) y = Math.max(y, (s.spots[row.ids[0]!]?.y ?? 0) + 11 * k);
      return y;
    };
    const sx = laid.cols[r.from]!.x - o;
    const thick = 1.1 + Math.log10(Math.max(1, sizeOf(r.root))) * 0.62;
    if (!headless) out.push({ line: r.low ? [[sx, edge], [sx, Math.max(rail, last(r.from) - 9 * k)]] : [[sx, edge], [sx, rail - 22 * k]], area: areaOf(r.root) < 0 ? area(r.from) : areaOf(r.root), wide: thick });
    for (let c = r.from; c <= r.to; c++) {
      const x = laid.cols[c]!.x - o;
      const y = last(c);
      if (y === 0) continue;
      if (c > r.from || headless) {
        const line: [number, number][] = [[x, rail]];
        if (y > rail) line.push([x, y - 9 * k]);
        if (!headless) line.unshift([sx, rail]);
        out.push({ line, area: area(c), wide: 1.2 });
      }
    }
  }
  // to every name
  const lasts = new Map<string, { x: number; from: number; to: number; area: number }>();
  s.spots.forEach((spot, i) => {
    if (!spot || spot.level === 0 || spot.level === 3) return;
    const col = colOf.get(i);
    if (col === undefined) return;
    const y = spot.y + middleOf(spot.level, k);
    const x = laid.cols[col]!.x - o;
    if (spot.level === 2) {
      out.push({ line: [[x, y - 9 * k], [x, y], [spot.x - 5, y]], area: areaOf(i), wide: 1.2 });
      return;
    }
    const up = s.spots[upOf(i)];
    const same = up && colOf.get(upOf(i)) === col && up.level !== 3;
    const px = same ? up.x + 3 : laid.cols[col]!.x + 3;
    const from = same ? up.y + (up.level === 0 ? 4 : (up.words.length || 1) * TYPE[up.level as 1 | 2].line * k + (up.about?.length ?? 0) * TYPE[1].line * k + (up.about ? 6 : 0)) : (s.tops[col] ?? 0) - 2;
    if (spot.x - px < 6) return;
    out.push({ line: [[px, y - 5], [px, y], [spot.x - 4, y]], area: areaOf(i), wide: 0.9 });
    const key = `${upOf(i)}|${col}`;
    const had = lasts.get(key);
    if (!had || had.to < y) lasts.set(key, { x: px, from, to: y, area: areaOf(i) });
  });
  for (const l of lasts.values()) if (l.to - 5 > l.from) out.push({ line: [[l.x, l.from], [l.x, l.to - 5]], area: l.area, wide: 0.9 });
  return out;
}

/** Along the branches from `a`, or from the middle of the band, to `b`. `off` keeps those that take the same way side by side. */
export function wayAlong(s: Scene, band: number, a: End | null, b: End, off: number): Line[] {
  const { laid } = s;
  const o = OUT * laid.letters.scale;
  const parts = (e: End) => {
    const col = laid.cols[e.col]!;
    const r = laid.regions[col.region]!;
    const headless = !r.words.length;
    const edge = edgeOf(s, band, r.low);
    return { col, r, x: col.x - o + off, sx: headless ? col.x - o + off : laid.cols[r.from]!.x - o + off, rail: (headless ? edge : railOf(s, band, r.low)) + off * 0.6, edge };
  };
  const B = parts(b);
  /** From where it leaves the band's edge to its end. */
  const down = (e: End, p: ReturnType<typeof parts>): [number, number][] =>
    e.col === p.r.from || p.sx === p.x ? [[p.sx, p.edge], [p.sx, e.y], [e.x, e.y]] : [[p.sx, p.edge], [p.sx, p.rail], [p.x, p.rail], [p.x, e.y], [e.x, e.y]];
  if (!a) return [[[laid.wide / 2, B.edge], ...down(b, B)]];
  const A = parts(a);
  if (a.col === b.col) return [[[a.x, a.y], [B.x, a.y], [B.x, b.y], [b.x, b.y]]];
  if (A.r === B.r && A.r.words.length) return [[[a.x, a.y], [A.x, a.y], [A.x, A.rail], [B.x, B.rail], [B.x, b.y], [b.x, b.y]]];
  const up = down(a, A).reverse();
  if (A.r.low === B.r.low) return [[...up, ...down(b, B)]];
  // under the band, and out on its other side at the same place
  return [[...up, [B.sx, A.edge]], down(b, B)];
}

export const longOf = (line: Line): number => line.reduce((s, p, i) => (i ? s + Math.abs(p[0] - line[i - 1]![0]) + Math.abs(p[1] - line[i - 1]![1]) : 0), 0);
