import type { Impact, ImpactHow } from "../../design";
import { wayOf, type Point, type Ring } from "../../round";

export type Kind = ImpactHow | "new";
export interface Item {
  id: string;
  how: Kind;
  why: string;
}
const order: Kind[] = ["clash", "changes", "again", "helps", "new"];

export function reviewOf(impact: Impact, ring: Ring) {
  const rows: Item[] = [...impact.hits, ...impact.added.map(({ id, text }) => ({ id, how: "new" as const, why: text }))].filter(({ id }) => ring.seats.has(id));
  const groups = order.map(how => ({ how, list: rows.filter(item => item.how === how) })).filter(g => g.list.length);
  const items = groups.flatMap(g => g.list);
  const byId = new Map(items.map(item => [item.id, item]));
  const source = rows.find(row => row.how === "new") ?? rows[0];
  return { impact, groups, items, byId, source };
}
export type Review = ReturnType<typeof reviewOf>;

/** A new twig cannot stand without its new parent. An existing place stays even if its change is declined. */
export function toggle(impact: Impact, omitted: ReadonlySet<string>, id: string) {
  const next = new Set(omitted);
  const added = new Map(impact.added.map(p => [p.id, p.up]));
  if (next.has(id)) {
    next.delete(id);
    for (let p = added.get(id); p && added.has(p); p = added.get(p)) next.delete(p);
  } else {
    next.add(id);
    if (added.has(id)) {
      for (const [child, p] of added) if (p && added.has(p) && next.has(p)) next.add(child);
    }
  }
  return next;
}

/** Each spoke is passed just once, from the graft towards the middle and then out. */
export function lightOf(ring: Ring, source: string, ids: readonly string[]) {
  const branches = new Set(ids.flatMap(id => wayOf(ring, id)));
  const queue = [source];
  const distance = new Map([[source, 0]]);
  const paths: { id: string; inward: boolean; step: number }[] = [];
  let depth = 1;
  for (const p of queue) {
    const up = ring.places.get(p)?.up;
    const step = distance.get(p)!;
    for (const n of [up, ...(ring.kids.get(p) ?? [])]) {
      if (!n || !branches.has(n) || distance.has(n)) continue;
      distance.set(n, step + 1);
      depth = Math.max(depth, step + 1);
      paths.push({ id: n === up ? p : n, inward: n === up, step });
      queue.push(n);
    }
  }
  return { paths, distance, depth };
}
export type Light = ReturnType<typeof lightOf>;

export function spread<T extends { y: number }>(marks: T[], top: number, bottom: number, step: number) {
  let edge = top;
  const out = [...marks].sort((a, b) => a.y - b.y).slice(0, Math.max(0, Math.floor((bottom - top) / step) + 1)).map(mark => {
    const y = Math.max(mark.y, edge);
    edge = y + step;
    return { ...mark, y };
  });
  edge = bottom;
  for (let i = out.length - 1; i >= 0; i--) {
    const mark = out[i]!;
    mark.y = Math.min(mark.y, edge);
    edge = mark.y - step;
  }
  return out;
}

/** Keep the caption line out of the source mark, even when a clash is right behind it. */
export function leader(from: Point, end: Point, avoid?: Point) {
  const direction = Math.sign(end.x - from.x);
  const midX = end.x + (from.x - end.x) * .25;
  const close = avoid && (avoid.x - from.x) * direction > 0 && (end.x - avoid.x) * direction > 0 &&
    Math.abs(avoid.y - from.y) < 27 && Math.abs(avoid.x - from.x) < 100;
  const bend = close ? (avoid.y >= from.y + 4 ? -1 : 1) * 55 : 0;
  const dx = close ? direction * 10 : (midX - from.x) * .5;
  const t = Math.min(.95, 10 / Math.max(1, Math.hypot(dx, bend)));
  return `M${from.x + dx * t} ${from.y + bend * t} C${from.x + dx} ${from.y + bend}, ${midX} ${end.y}, ${end.x} ${end.y}`;
}

/** Keep both ends of a crowded arc, and names at equal intervals along it. */
export function sample<T>(ordered: readonly T[], limit: number): readonly T[] {
  if (ordered.length <= limit) return ordered;
  return Array.from({ length: limit }, (_, i) => ordered[Math.round(i * (ordered.length - 1) / Math.max(1, limit - 1))]!);
}
