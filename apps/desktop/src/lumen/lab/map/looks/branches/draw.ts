// The lines of the branches, as paths, worked out from where the cards stand. A branch is a filled shape and no stroke:
// as thick as what still hangs on it is many, so its weight can be followed with the eye to the finest twig.

import { mid } from "../../../../canvas/camera";
import type { Box, Spot } from "../../../../canvas/types";
import type { Arrangement } from "../../look";
import type { Scene } from "../../scene";
import { HEAD, RING, SWING } from "./grow";

/** Px of a branch that carries `n`. */
const weigh = (n: number): number => 1.5 + 5.6 * n ** 0.64;
/** Where a twig comes into a card, from its upper edge. */
const ENTRY = 34;
const TURN = 46;

type Point = Spot & { w: number };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** A shape along points, as wide as each says. */
function ribbon(points: readonly Point[]): string {
  const [there, back]: [string[], string[]] = [[], []];
  points.forEach((p, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(-(b.y - a.y) / l) * (p.w / 2), ((b.x - a.x) / l) * (p.w / 2)];
    there.push(`${r1(p.x + nx)} ${r1(p.y + ny)}`);
    back.push(`${r1(p.x - nx)} ${r1(p.y - ny)}`);
  });
  return `M${there.join("L")}L${back.reverse().join("L")}Z`;
}
/** Fine lines along the inside of a thick one, as an engraver shades a round thing: each ends where there is no room. */
function grain(points: readonly Point[]): string {
  let out = "";
  const most = Math.max(...points.map((p) => p.w));
  for (let o = 5; o < most / 2; o += 5)
    for (const s of [1, -1]) {
      let pen = false;
      points.forEach((p, i) => {
        if (o > p.w / 2 - 2.5) return void (pen = false);
        const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        out += `${pen ? "L" : "M"}${r1(p.x - (s * o * (b.y - a.y)) / l)} ${r1(p.y + (s * o * (b.x - a.x)) / l)}`;
        pen = true;
      });
    }
  return out;
}
const curve = (a: Spot, b: Spot, c: Spot, d: Spot, t: number): Spot => {
  const u = 1 - t;
  const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y };
};
const bezier = (a: Spot, b: Spot, c: Spot, d: Spot, from: number, to: number, steps = 10): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => ({ ...curve(a, b, c, d, i / steps), w: from + ((to - from) * i) / steps }));

export interface Drawn {
  area: string;
  /** The bough and all that hangs on it. */
  solid: string;
  /** Twigs to what is not settled yet: lines, drawn dashed. */
  loose: string;
  /** From each tick of the ring a hair into the trunk, and those of what is not settled. */
  hairs: string;
  thin: string;
  /** The light along the trunk. */
  light: string;
  grain: string;
  ticks: string;
  heavy: string;
  arc: string;
  /** Where the trunk is thickest and where it has become the bough: for its colour. */
  from: Spot;
  to: Spot;
}

const ringAt = (deg: number, out = 0): Spot => {
  const a = (deg * Math.PI) / 180;
  return { x: Math.cos(a) * (RING.x + out), y: Math.sin(a) * (RING.y + out) };
};
const normal = (deg: number): Spot => {
  const a = (deg * Math.PI) / 180;
  const n = { x: Math.cos(a) / RING.x, y: Math.sin(a) / RING.y };
  const l = Math.hypot(n.x, n.y);
  return { x: n.x / l, y: n.y / l };
};

/** How far beyond its parent's outer edge a thing's inner edge is at least when it stands beside it and not under it. */
const BESIDE = 40;
/** How a thing hangs, read from where both stand: so whoever put it there, and whenever, its line is the same. `reach`: it
 *  stands where no stem comes past, and gets a line of its own. */
export function hangsAs(own: Box, up: Box, s: 1 | -1): "under" | "beside" | "reach" {
  const into = s > 0 ? own.x - up.x : up.x + up.w - own.x - own.w;
  if (into >= up.w + BESIDE) return own.y >= up.y - 1 ? "beside" : "reach";
  return into >= SWING && own.y >= up.y + up.h + 6 ? "under" : "reach";
}

/** `by`: how thick the branches are for this distance; from near they would be pipes. */
export function drawn(scene: Scene, stands: Arrangement, by = 1): Drawn[] {
  const thick = (n: number) => by * weigh(n);
  // the ring is the middle of all of it: everything here is counted from there
  const c0 = mid(stands.heart);
  const at = { boxes: new Map([...stands.boxes].map(([id, b]) => [id, { ...b, x: b.x - c0.x, y: b.y - c0.y }])) };
  /** A bough goes with its area's name. `side`: to which side of the name its things lie; `ring`: on which side of the middle
   *  the area is, which is the other one once somebody carried it across. */
  const boughs = new Map(
    scene.areas.flatMap((a) => {
      const place = stands.areas.get(a.id);
      if (!place) return [];
      const [x, y] = [place.head.x - c0.x, place.head.y + HEAD.foot - c0.y];
      const own = a.things.flatMap((id) => at.boxes.get(id) ?? []);
      const middle = own.length ? own.reduce((n, b) => n + b.x + b.w / 2, 0) / own.length : x;
      return [[a.id, { x, y, side: place.side < 0 ? (-1 as const) : (1 as const), ring: middle < 0 ? (-1 as const) : (1 as const) }] as const];
    }),
  );
  const many = new Map<string, number>();
  const count = (id: string): number => {
    let n = many.get(id);
    if (n === undefined) many.set(id, (n = 1 + (scene.hangs.get(id) ?? []).reduce((m, k) => m + count(k), 0)));
    return n;
  };
  const settled = (id: string) => scene.things.get(id)!.state !== "draft" && scene.things.get(id)!.kind !== "idea";

  // each area has the part of the ring its decisions take, on its side and in the order of the rows
  const arcs = new Map<string, [number, number]>();
  for (const s of [1, -1] as const) {
    const row = scene.areas.filter((a) => boughs.get(a.id)?.ring === s).sort((a, b) => boughs.get(a.id)!.y - boughs.get(b.id)!.y);
    const all = row.reduce((n, a) => n + a.things.length + 3, 0);
    const [span, apart] = [160, 5];
    let deg = -span / 2;
    for (const a of row) {
      const own = ((a.things.length + 3) / all) * (span - apart * (row.length - 1));
      arcs.set(a.id, s > 0 ? [deg, deg + own] : [180 - deg, 180 - deg - own]);
      deg += own + apart;
    }
  }

  return scene.areas.flatMap((area) => {
    const bough = boughs.get(area.id);
    const arc = arcs.get(area.id);
    if (!bough || !arc) return [];
    const s = bough.side;
    let [solid, loose] = ["", ""];
    const inner = (b: Box) => (s > 0 ? b.x : b.x + b.w);
    const outer = (b: Box) => (s > 0 ? b.x + b.w : b.x);

    const twig = (id: string, x: number, from: number, width: number) => {
      const b = at.boxes.get(id)!;
      const to = { x: inner(b), y: b.y + Math.min(ENTRY, b.h / 2) };
      const start = { x, y: Math.max(from, to.y - TURN) };
      const [c1, c2] = [{ x, y: to.y - 8 }, { x: x + s * 10, y: to.y }];
      if (settled(id)) solid += ribbon(bezier(start, c1, c2, to, width, Math.max(4, width * 0.62), 8));
      else loose += `M${r1(start.x)} ${r1(start.y)}C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(to.x)} ${r1(to.y)}`;
    };
    /** A stem down a column from `top`, and a twig into each card on it. */
    const column = (kids: readonly string[], x: number, top: number) => {
      const row = [...kids].sort((a, b) => at.boxes.get(a)!.y - at.boxes.get(b)!.y);
      let left = row.reduce((n, id) => n + count(id), 0);
      const points: Point[] = [{ x, y: top, w: thick(left) }];
      const sure = row.some(settled);
      let y = top;
      row.forEach((id, i) => {
        const b = at.boxes.get(id)!;
        const fork = Math.max(y, b.y + Math.min(ENTRY, b.h / 2) - TURN);
        points.push({ x, y: fork, w: thick(left) });
        twig(id, x, y, thick(count(id)));
        left -= count(id);
        if (i < row.length - 1) points.push({ x, y: fork + TURN * 0.7, w: thick(left) });
        y = fork;
      });
      const last = points[points.length - 1]!;
      if (sure) solid += ribbon(points);
      else loose += `M${r1(x)} ${r1(top)}L${r1(x)} ${r1(last.y)}`;
    };
    /** To something that was put elsewhere: out of the edge that looks to it, and into it from the side it comes from. */
    const reach = (from: Box, id: string) => {
      const to = at.boxes.get(id)!;
      const edge = (b: Box, o: Spot) => {
        const [c, dx, dy] = [mid(b), o.x - mid(b).x, o.y - mid(b).y];
        const across = Math.abs(dx) / Math.max(1, b.w) > Math.abs(dy) / Math.max(1, b.h);
        return across ? { p: { x: c.x + (Math.sign(dx) * b.w) / 2, y: c.y }, n: { x: Math.sign(dx), y: 0 } } : { p: { x: c.x, y: c.y + (Math.sign(dy) * b.h) / 2 }, n: { x: 0, y: Math.sign(dy) || 1 } };
      };
      const [a, b] = [edge(from, mid(to)), edge(to, mid(from))];
      const pull = Math.min(320, 0.45 * Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y));
      const [c1, c2] = [{ x: a.p.x + a.n.x * pull, y: a.p.y + a.n.y * pull }, { x: b.p.x + b.n.x * pull, y: b.p.y + b.n.y * pull }];
      const w = thick(count(id));
      if (settled(id)) solid += ribbon(bezier(a.p, c1, c2, b.p, w, Math.max(4, w * 0.62), 24));
      else loose += `M${r1(a.p.x)} ${r1(a.p.y)}C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(b.p.x)} ${r1(b.p.y)}`;
    };
    const columnsOf = (kids: readonly string[]) => {
      const by = new Map<number, string[]>();
      for (const id of kids) {
        const x = Math.round(inner(at.boxes.get(id)!) - s * SWING);
        by.set(x, [...(by.get(x) ?? []), id]);
      }
      return [...by].sort((a, b) => s * (a[0] - b[0]));
    };
    /** A level branch over columns that stand side by side, with a stem down into each. */
    const level = (columns: [number, string[]][], points: Point[], y: number, d = s) => {
      let left = columns.reduce((n, [, k]) => n + k.reduce((m, id) => m + count(id), 0), 0);
      const bend = 40;
      columns.forEach(([x, kids], i) => {
        const own = kids.reduce((m, id) => m + count(id), 0);
        const fork = { x: x - d * bend * 1.5, y };
        points.push({ ...fork, w: thick(left) });
        const down = Math.min(...kids.map((id) => at.boxes.get(id)!.y)) + ENTRY - TURN;
        const to = Math.max(y + 12, Math.min(y + bend * 1.5, down));
        if (kids.some(settled)) solid += ribbon(bezier(fork, { x: x - d * bend * 0.3, y }, { x, y: y + (to - y) * 0.35 }, { x, y: to }, thick(own), thick(own), 8));
        else loose += `M${r1(fork.x)} ${y}C${r1(x - d * bend * 0.3)} ${y} ${x} ${r1(y + (to - y) * 0.35)} ${x} ${r1(to)}`;
        column(kids, x, to - 2);
        left -= own;
        if (i < columns.length - 1) points.push({ x, y, w: thick(left) });
      });
      return points;
    };
    const hang = (id: string) => {
      const kids = (scene.hangs.get(id) ?? []).filter((k) => at.boxes.has(k));
      const b = at.boxes.get(id);
      if (!kids.length || !b) return;
      const as = (how: string) => kids.filter((k) => hangsAs(at.boxes.get(k)!, b, s) === how);
      const under = as("under");
      const beside = columnsOf(as("beside"));
      for (const k of as("reach")) reach(b, k);
      for (const [x, row] of columnsOf(under)) column(row, x, b.y + b.h - 1);
      const [first] = beside;
      if (beside.length === 1 && first![1].length === 1) {
        // one alone beside it: straight across
        const to = at.boxes.get(first![1][0]!)!;
        const [p, q] = [{ x: outer(b), y: b.y + ENTRY + 12 }, { x: inner(to), y: to.y + ENTRY + 12 }];
        const w = thick(count(first![1][0]!));
        const half = (p.x + q.x) / 2;
        if (settled(first![1][0]!)) solid += ribbon(bezier(p, { x: half, y: p.y }, { x: half, y: q.y }, q, w, Math.max(4, w * 0.7)));
        else loose += `M${r1(p.x)} ${r1(p.y)}C${r1(half)} ${r1(p.y)} ${r1(half)} ${r1(q.y)} ${r1(q.x)} ${r1(q.y)}`;
      } else if (first) {
        // over the heads of the first ones to those further out
        const y = b.y - 17;
        const p = { x: outer(b), y: b.y + ENTRY };
        const sum = (rows: [number, string[]][]) => rows.reduce((n, [, r]) => n + r.reduce((m, k) => m + count(k), 0), 0);
        const all = sum(beside);
        const near = Math.abs(first[0] - p.x) < 60;
        let rest = beside;
        let start = p;
        if (near) {
          start = { x: first[0], y: b.y + 6 };
          column(first[1], first[0], b.y + 4);
          solid += ribbon(bezier(p, { x: p.x + s * 26, y: p.y }, { x: start.x - s * 2, y: start.y + 26 }, start, thick(all), thick(all)));
          rest = beside.slice(1);
        }
        if (rest.length) {
          const w = thick(sum(rest));
          const up = near ? bezier(start, { x: start.x, y: y + 4 }, { x: start.x + s * 10, y }, { x: start.x + s * 34, y }, w, w) : bezier(p, { x: p.x + s * 34, y: p.y }, { x: p.x + s * 14, y }, { x: p.x + s * 56, y }, w, w);
          const run = level(rest, up, y);
          solid += ribbon(run);
        }
      }
    };
    for (const id of area.things) hang(id);

    // the trunk: from its part of the ring to where its bough lies level
    const n = area.things.length;
    const deg = (arc[0] + arc[1]) / 2;
    const [root, out] = [ringAt(deg, 26), normal(deg)];
    const top = (scene.hangs.get(area.id) ?? []).filter((id) => at.boxes.has(id));
    /** Something hangs from the bough when it stands below it and clear of its beginning. */
    const hung = top.filter((id) => at.boxes.get(id)!.y > bough.y + 6 && s * (inner(at.boxes.get(id)!) - bough.x) >= SWING);
    const columns = columnsOf(hung);
    const r = bough.ring;
    // across the middle the trunk comes to the other end of the bough: the one that looks to the ring
    const end = { x: r === s ? bough.x : Math.max(s * bough.x, ...columns.map(([x]) => s * x)) * s + s * 110, y: bough.y };
    const far = Math.hypot(end.x - root.x, end.y - root.y);
    // over and under the ring it keeps to the middle, clear of the cards that hang from its own bough
    const free = Math.abs(end.x) - 150;
    const steep = Math.abs(end.y) > RING.y + 40;
    const swing = root.x * r + out.x * r * far * 0.46;
    const c1 = { x: r * (steep ? Math.min(swing, free) : swing), y: root.y + out.y * far * (steep ? 0.4 : 0.46) };
    const c2 = { x: r * Math.max(40, Math.abs(end.x) - (steep ? 300 : Math.max(170, far * 0.42))), y: end.y };
    const [w, full] = [thick(n), 0.3];
    const line = Array.from({ length: 97 }, (_, i) => {
      const t = i / 96;
      // it comes out of its hairs, is thickest there and grows finer all the way
      return { ...curve(root, c1, c2, end, t), w: t < full ? w * 1.5 * Math.sin((t / full) * 1.5708) ** 1.4 : w * (1.5 - 0.5 * ((t - full) / (1 - full)) ** 0.7) };
    });
    const whole = columns.length ? level(r === s ? columns : [...columns].reverse(), [...line], bough.y, r === s ? s : (-s as 1 | -1)) : line;
    // under the name there is always a bough, though nothing hangs from that end
    if (r !== s) whole.push({ x: bough.x, y: bough.y, w: thick(1) });
    solid += ribbon(whole);
    const ends = [bough.x, end.x, ...columns.map(([x]) => x)];
    for (const id of top)
      if (!hung.includes(id)) {
        // from the place on the bough that is nearest
        const x = Math.min(Math.max(mid(at.boxes.get(id)!).x, Math.min(...ends)), Math.max(...ends));
        reach({ x, y: bough.y, w: 0, h: 0 }, id);
      }
    const shade = grain(whole);
    const light = `M${line.slice(22).map((p) => `${r1(p.x)} ${r1(p.y)}`).join("L")}`;

    let [hairs, thin, ticks, heavy] = ["", "", "", ""];
    const neck = line[36]!;
    const before = line[30]!;
    const l = Math.hypot(neck.x - before.x, neck.y - before.y) || 1;
    const dir = { x: (neck.x - before.x) / l, y: (neck.y - before.y) / l };
    const reachIn = Math.hypot(neck.x - root.x, neck.y - root.y);
    area.things.forEach((id, i) => {
      const share = n > 1 ? i / (n - 1) : 0.5;
      const a = arc[0] + (arc[1] - arc[0]) * (0.04 + 0.92 * share);
      const big = scene.things.get(id)!.tier === 0;
      const [p, q, o] = [ringAt(a), ringAt(a, big ? 40 : 22), normal(a)];
      if (big) heavy += `M${r1(p.x)} ${r1(p.y)}L${r1(q.x)} ${r1(q.y)}`;
      else ticks += `M${r1(p.x)} ${r1(p.y)}L${r1(q.x)} ${r1(q.y)}`;
      const across = (share - 0.5) * neck.w * 0.8 * r;
      const to = { x: neck.x - dir.y * across, y: neck.y + dir.x * across };
      const d = `M${r1(q.x)} ${r1(q.y)}C${r1(q.x + o.x * reachIn * 0.4)} ${r1(q.y + o.y * reachIn * 0.4)} ${r1(to.x - dir.x * reachIn * 0.5)} ${r1(to.y - dir.y * reachIn * 0.5)} ${r1(to.x)} ${r1(to.y)}`;
      if (settled(id)) hairs += d;
      else thin += d;
    });
    const ring = Array.from({ length: 13 }, (_, i) => ringAt(arc[0] + ((arc[1] - arc[0]) * i) / 12));
    return [{ area: area.id, solid, loose, hairs, thin, light, grain: shade, ticks, heavy, arc: `M${ring.map((p) => `${r1(p.x)} ${r1(p.y)}`).join("L")}`, from: root, to: end }];
  });
}

export interface Cord {
  id: string;
  d: string;
  /** Where it comes to what carries: that end is drawn. */
  end: Spot;
}
/** A line between two cards, from side to side, so that it leaves both of them level. */
export function cord(id: string, a: Box, b: Box): Cord {
  const [p, q] = [mid(a), mid(b)];
  const apart = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
  let [from, to, c1, c2]: Spot[] = [p, q, p, q];
  if (apart > 20) {
    const s = q.x > p.x ? 1 : -1;
    from = { x: p.x + (s * a.w) / 2, y: p.y };
    to = { x: q.x - (s * b.w) / 2, y: q.y };
    const k = Math.max(60, Math.abs(to.x - from.x) * 0.45);
    [c1, c2] = [{ x: from.x + s * k, y: from.y }, { x: to.x - s * k, y: to.y }];
  } else {
    // one over the other: out at the side away from the middle, and in again
    const s = p.x >= 0 ? 1 : -1;
    from = { x: s < 0 ? a.x : a.x + a.w, y: p.y };
    to = { x: s < 0 ? b.x : b.x + b.w, y: q.y };
    const x = (s < 0 ? Math.min(from.x, to.x) : Math.max(from.x, to.x)) + s * Math.min(220, 50 + Math.abs(q.y - p.y) * 0.22);
    [c1, c2] = [{ x, y: from.y }, { x, y: to.y }];
  }
  return { id, d: `M${r1(from.x)} ${r1(from.y)}C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(to.x)} ${r1(to.y)}`, end: to };
}
