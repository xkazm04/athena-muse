// Every place stays. Once a design was seen, everything on it keeps its place; what is new gets one beside what it belongs
// to, and only where there is no room do things of the same area make way. The look arranges the whole when a design is
// opened for the first time and when somebody tidies up, never else. Pure: the same places and the same design give the
// same picture, and what comes out put in again changes nothing.

import { around, grow, meet, mid } from "../../canvas/camera";
import type { Box, Size, Spot } from "../../canvas/types";
import type { AreaPlace, Arrangement, Look } from "./look";
import type { Sizes } from "./measure";
import { ASIDE, HEART, aside, nearOf, seated, withHanging, type Spots } from "./place";
import type { Area, Large, Scene, Thing } from "./scene";

/** Where something stands that nobody moved, and the room it took. Of an area it is its ground, with its name's place. */
export interface Stood extends Box {
  head?: Spot;
  /** The area a thing stood in: known while the window is open. */
  area?: string | null;
  /** It is not in the design now. It may come back, and stands there again if nothing else does. */
  gone?: boolean;
}
export type Settled = ReadonlyMap<string, Stood>;

/** Px between two things below which one of them makes way. */
const TIGHT = 10;
/** Px from what it belongs to up to which a free place is near enough, so that nothing has to make way. */
const NEAR = 900;
/** The zoom a large design is seen at as a whole: names keep their size there, so they take more of the world. */
const WHOLE = 0.18;
/** How the whole should be shaped, as a window is. */
const ASPECT = 1.6;

/** The large cards of a settled design. */
export const largeIn = (was: Settled | null, look: Look, more = true): Large | null => (was ? { held: new Set([...was].filter(([, b]) => !b.head && !b.gone && Math.abs(b.w - look.card.width[0]) < 1).map(([id]) => id)), more } : null);

export function settledOf(at: Arrangement, scene: Scene): Settled {
  const out = new Map<string, Stood>([[HEART, at.heart]]);
  for (const [id, a] of at.areas) out.set(id, { ...a.box, head: a.head });
  for (const [id, b] of at.boxes) out.set(id, { x: b.x, y: b.y, w: b.w, h: b.h, area: scene.things.get(id)?.area ?? null });
  return out;
}

const by = <T extends Spot>(b: T, dx: number, dy: number): T => ({ ...b, x: b.x + dx, y: b.y + dy });
const boundsOf = (at: Omit<Arrangement, "bounds">): Box => grow(around([at.heart, ...[...at.areas.values()].map((a) => a.box), ...at.boxes.values()]), 40);

/** The room of an area's name, over which nothing comes. */
function nameRoom(a: Area, { head, side }: AreaPlace, look: Look): Box {
  const [own, k] = [look.headSize(a, Infinity), Math.max(1, look.head.least / WHOLE)];
  const [w, top] = [own.w * k, head.y + own.dy * k];
  return { x: side < 0 ? head.x - w : head.x + own.dx * k, y: top, w, h: Math.max(own.h * k, head.y + look.steps.below / 2 - top) };
}

export interface Standing {
  /** What the look would have arranged, with everything at its settled place; what the person put lies over it. */
  at: Arrangement;
  settled: Settled;
}

/** `spots`: what the person put somewhere. `not`: what is only shown and not there yet: it gets a place, nobody makes way
 *  for it and nothing of it is kept. */
export function stand(was: Settled | null, scene: Scene, sizes: Sizes, look: Look, spots: Spots, not: ReadonlySet<string> = new Set()): Standing {
  const known = (id: string) => was?.has(id) ?? false;
  if (!was || !scene.areas.some((a) => known(a.id))) {
    const bare: Scene = { ...scene, things: new Map([...scene.things].filter(([, t]) => t.kind !== "idea")) };
    const own = look.arrange(bare, sizes);
    const fresh = seated(own, scene, sizes, scene.areas.flatMap((a) => (own.areas.has(a.id) ? [nameRoom(a, own.areas.get(a.id)!, look)] : [])));
    // the middle stood there already while the design was empty
    const heart = was?.get(HEART);
    const [dx, dy] = heart ? [mid(heart).x - mid(fresh.heart).x, mid(heart).y - mid(fresh.heart).y] : [0, 0];
    const at: Arrangement = !dx && !dy ? fresh : { boxes: new Map([...fresh.boxes].map(([k, b]) => [k, by(b, dx, dy)])), areas: new Map([...fresh.areas].map(([k, a]) => [k, { ...a, head: by(a.head, dx, dy), box: by(a.box, dx, dy) }])), heart: by(fresh.heart, dx, dy), bounds: by(fresh.bounds, dx, dy) };
    const settled = new Map(settledOf(at, scene));
    for (const id of not) settled.delete(id);
    return { at, settled };
  }
  return standing(was, scene, sizes, look, spots, not);
}

function standing(was: Settled, scene: Scene, sizes: Sizes, look: Look, spots: Spots, not: ReadonlySet<string>): Standing {
  const s = look.steps;
  const sizeOf = (id: string): Size => ({ w: sizes.get(id)!.w, h: sizes.get(id)!.h + (scene.things.get(id)!.tier === 0 ? (look.bears ?? 0) : 0) });
  const heartWas = was.get(HEART);
  const heart: Box = heartWas ?? look.arrange({ ...scene, areas: [], things: new Map() }, sizes).heart;
  const heartNow = spots.has(HEART) ? { ...heart, ...spots.get(HEART)! } : heart;
  const areas = new Map<string, AreaPlace>();
  const boxes = new Map<string, Box>();
  const things = [...scene.things.values()].filter((t) => sizes.has(t.id));
  const inside = (a: Area) => a.things.filter((id) => sizes.has(id));

  for (const a of scene.areas) {
    const g = was.get(a.id);
    if (!g?.head) continue;
    const box = { x: g.x, y: g.y, w: g.w, h: g.h };
    // the side a look gave it is the side its things lie to
    areas.set(a.id, { box, head: g.head, side: g.head.x <= mid(box).x ? 1 : -1 });
  }
  const stays = (t: Thing): boolean => {
    const own = was.get(t.id);
    return !!own && (t.area === null || areas.has(t.area)) && (own.area === undefined || own.area === t.area || spots.has(t.id));
  };
  const come: Thing[] = [];
  /** What got another place or more room now: the ground of its area grows with it. */
  const touched = new Set<string>();
  const grown: string[] = [];
  for (const t of things) {
    const own = was.get(t.id);
    if (!stays(t) || (own!.gone && !spots.has(t.id))) {
      come.push(t);
      continue;
    }
    const size = sizeOf(t.id);
    boxes.set(t.id, { x: own!.x, y: own!.y, ...size });
    if (size.h > own!.h + 0.5 || size.w > own!.w + 0.5) {
      grown.push(t.id);
      touched.add(t.id);
    }
  }

  /** How far the person carried an area from where it had settled. */
  const off = (area: string | null): Spot => {
    const [to, from] = [area ? spots.get(area) : undefined, area ? areas.get(area)?.head : undefined];
    return to && from ? { x: to.x - from.x, y: to.y - from.y } : { x: 0, y: 0 };
  };
  const areaOf = (id: string) => scene.things.get(id)!.area;
  /** Where all of it is seen: the person's places over the settled ones. */
  const now = new Map<string, Box>();
  const see = (id: string) => {
    const [b, own, o] = [boxes.get(id)!, spots.get(id), off(areaOf(id))];
    now.set(id, own ? { ...b, ...own } : by(b, o.x, o.y));
  };
  for (const id of boxes.keys()) see(id);
  const groundOf = (id: string): Box => {
    const o = off(id);
    return by(areas.get(id)!.box, o.x, o.y);
  };
  const nameOf = (a: Area): Box | null => {
    const place = areas.get(a.id);
    return place ? nameRoom(a, { ...place, head: by(place.head, off(a.id).x, off(a.id).y) }, look) : null;
  };

  // ---------- areas that are new ----------
  for (const a of scene.areas) {
    if (areas.has(a.id)) continue;
    const alone: Scene = { ...scene, areas: [a], things: new Map(inside(a).map((id) => [id, scene.things.get(id)!])), ties: [], clashes: [] };
    const own = look.arrange(alone, sizes);
    const place = own.areas.get(a.id);
    if (!place) continue;
    const block = { place, boxes: [...own.boxes] };
    const turned = (x: number, w: number) => -x - w;
    const ways = [block];
    if (place.side) ways.push({ place: { box: { ...place.box, x: turned(place.box.x, place.box.w) }, head: { x: -place.head.x, y: place.head.y }, side: -place.side as 1 | -1 }, boxes: block.boxes.map(([k, b]) => [k, { ...b, x: turned(b.x, b.w) }]) });
    const others = [...areas.keys()].map(groundOf);
    // what the person put far from its area is in the way too
    const stood = [...others, heartNow, ...now.values()];
    const [c, whole] = [mid(heartNow), around([heartNow, ...others])];
    let best: { cost: number; dx: number; dy: number; way: (typeof ways)[number] } | null = null;
    for (const way of ways) {
      const g = way.place.box;
      for (const p of [heartNow, ...others])
        for (const x of [p.x, mid(p).x - g.w / 2, p.x + p.w - g.w, p.x + p.w + s.apart, p.x - g.w - s.apart, c.x + 330, c.x - 330 - g.w])
          for (const y of [p.y, mid(p).y - g.h / 2, p.y + p.h - g.h, p.y + p.h + s.apart, p.y - g.h - s.apart]) {
            const at = { x, y, w: g.w, h: g.h };
            // things that lie to one side of their name lie to that side of the middle
            if (way.place.side > 0 && x < c.x + 300) continue;
            if (way.place.side < 0 && x + g.w > c.x - 300) continue;
            if (stood.some((b) => meet(b, at, s.apart - 1))) continue;
            const m = mid(at);
            const all = around([whole, at]);
            const cost = Math.hypot((m.x - c.x) / ASPECT, m.y - c.y) + 0.35 * Math.max(all.w / ASPECT, all.h);
            if (!best || cost < best.cost - 0.5) best = { cost, dx: x - g.x, dy: y - g.y, way };
          }
    }
    const { dx, dy, way } = best ?? { dx: whole.x + whole.w + s.apart - place.box.x, dy: whole.y - place.box.y, way: block };
    areas.set(a.id, { ...way.place, box: by(way.place.box, dx, dy), head: by(way.place.head, dx, dy) });
    for (const [id, b] of way.boxes) {
      if (not.has(id) && !not.has(a.id)) continue;
      boxes.set(id, by(b, dx, dy));
      see(id);
    }
  }

  // ---------- room for one ----------
  const names = () => scene.areas.flatMap((a) => nameOf(a) ?? []);
  /** Whether a thing can stand there: on nothing, over no name, and not on the ground of another area. */
  const free = (id: string, b: Box, gap: number): boolean => {
    const area = areaOf(id);
    for (const [k, o] of now) if (k !== id && meet(o, b, gap)) return false;
    // where one stood that the person carried away: they may take that back
    for (const [k, o] of boxes) {
      if (k === id || !spots.has(k)) continue;
      const w = off(areaOf(k));
      if (meet(by(o, w.x, w.y), b, gap)) return false;
    }
    if (meet(heartNow, b, s.apart / 2)) return false;
    for (const n of names()) if (meet(n, b)) return false;
    for (const k of areas.keys()) if (k !== area && meet(groundOf(k), b, s.apart - 1)) return false;
    return true;
  };
  /** Its place beside what it belongs to: under the last that hangs there too, under or beside what it hangs on, else as
   *  near as there is one. */
  const find = (t: Thing): { box: Box; far: number } | null => {
    const size = sizeOf(t.id);
    const place = t.area ? areas.get(t.area) : undefined;
    const side = place?.side === -1 ? -1 : 1;
    const o = off(t.area);
    const up = t.under ? now.get(t.under) : undefined;
    const top = place ? place.head.y + o.y + s.below : -Infinity;
    const start: Spot = place ? { x: place.head.x + o.x, y: top } : { x: mid(heartNow).x, y: heartNow.y + heartNow.h };
    /** From an inner edge, whichever side that is. */
    const from = (x: number, y: number): Box => ({ x: side > 0 ? x : x - size.w, y, ...size });
    const inner = (b: Box) => (side > 0 ? b.x : b.x + b.w);
    const outer = (b: Box) => (side > 0 ? b.x + b.w : b.x);
    const beside = (scene.hangs.get(t.under ?? t.area ?? "") ?? []).filter((k) => k !== t.id && now.has(k) && !spots.has(k));
    const tries: [Box, number][] = [];
    for (const k of beside) {
      const own = now.get(k)!;
      const branch = [...withHanging([k], scene)].flatMap((x) => (now.has(x) && !spots.has(x) ? now.get(x)! : [])).filter((b) => b.x < own.x + own.w && own.x < b.x + b.w);
      tries.push([from(inner(own), Math.max(...branch.map((b) => b.y + b.h)) + s.gap), 0], [from(inner(own), own.y + own.h + s.gap), 20]);
    }
    if (up) tries.push([from(inner(up) + side * s.into, up.y + up.h + s.level), 0], [from(outer(up) + side * s.beside, up.y), 40]);
    const mine = [...now].filter(([k]) => areaOf(k) === t.area && !spots.has(k)).map(([, b]) => b);
    if (place && !mine.length) tries.push([from(start.x, top), 0]);
    for (const b of mine) {
      tries.push([from(inner(b), b.y + b.h + s.gap), 120], [from(outer(b) + side * s.beside, b.y), 160], [from(outer(b) + side * s.beside, top), 160]);
      if (up || !place) tries.push([from(inner(b), b.y - size.h - s.gap), 160]);
    }
    if (!place) for (const x of [0, 1, 2, 3, 4, 5]) for (const turn of [1, -1]) tries.push([by({ x: start.x - size.w / 2, y: start.y + s.apart, ...size }, turn * x * (size.w + s.gap), 0), 0]);
    const last = beside.length ? now.get(beside[beside.length - 1]!)! : up;
    const goal = last ? mid(last) : { x: start.x + (side * size.w) / 2, y: top };
    let best: { box: Box; cost: number; far: number } | null = null;
    for (const [box, less] of tries) {
      if (box.y < top - 0.5) continue;
      const m = mid(box);
      const far = Math.hypot(m.x - goal.x, m.y - goal.y);
      if (best && far + less >= best.cost) continue;
      if (free(t.id, box, s.gap - 1)) best = { box, cost: far + less, far };
    }
    return best;
  };
  /** Things of the same area below `id` go down as far as they must, or nothing moves: a name, another area or something the
   *  person put stands in the way. */
  const shove = (id: string, at: Box): boolean => {
    const area = areaOf(id);
    const to = new Map(now).set(id, at);
    const queue = [id];
    for (let i = 0; queue.length; i++) {
      if (i > 2000) return false;
      const c = to.get(queue.shift()!)!;
      for (const [k, b] of to) {
        if (b === c || !meet(b, c, TIGHT)) continue;
        if (areaOf(k) !== area || spots.has(k) || not.has(k) || k === id) return false;
        to.set(k, { ...b, y: c.y + c.h + s.gap });
        queue.push(k);
      }
    }
    const moved = [...to].filter(([k, b]) => b !== now.get(k));
    const hard = [heartNow, ...names(), ...[...areas.keys()].filter((k) => k !== area).map(groundOf)];
    if (moved.some(([, b]) => hard.some((h) => meet(h, b, TIGHT)))) return false;
    const o = off(area);
    for (const [k, b] of moved) {
      now.set(k, b);
      touched.add(k);
      if (!spots.has(k)) boxes.set(k, by(b, -o.x, -o.y));
    }
    return true;
  };
  const settle = (t: Thing, b: Box) => {
    const o = off(t.area);
    touched.add(t.id);
    boxes.set(t.id, by(b, -o.x, -o.y));
    now.set(t.id, spots.has(t.id) ? { ...b, ...spots.get(t.id)! } : b);
  };
  /** There is always a place outside of all of it, at the height of what it belongs to. */
  const outside = (t: Thing): Box => {
    const size = sizeOf(t.id);
    const place = t.area ? areas.get(t.area) : undefined;
    const all = around([heartNow, ...now.values(), ...[...areas.keys()].map(groundOf)]);
    const [side, o] = [place?.side === -1 ? -1 : 1, off(t.area)];
    let b: Box = { ...size, x: side > 0 ? all.x + all.w + s.apart : all.x - size.w - s.apart, y: (place ? place.head.y + o.y : all.y) + s.below };
    while (!free(t.id, b, s.gap - 1)) b = by(b, side * (size.w + s.gap), 0);
    return b;
  };
  const enter = (t: Thing) => {
    const old = was.get(t.id);
    if (old?.gone && stays(t)) {
      const o = off(t.area);
      const there = by({ x: old.x, y: old.y, ...sizeOf(t.id) }, o.x, o.y);
      if (free(t.id, there, TIGHT)) return settle(t, there);
    }
    if (t.kind === "idea") {
      const stray = [...now].filter(([k]) => k !== t.id && (spots.has(k) || !areaOf(k))).map(([, b]) => b);
      return settle(t, aside(sizeOf(t.id), nearOf(t.near, now, areas, heartNow), [heartNow, ...names(), ...[...areas.keys()].map(groundOf), ...stray], ASIDE));
    }
    const near = find(t);
    if (near && (near.far <= NEAR || not.has(t.id))) return settle(t, near.box);
    const place = t.area ? areas.get(t.area) : undefined;
    const up = t.under ? now.get(t.under) : undefined;
    if (!not.has(t.id) && place) {
      const [side, o, size] = [place.side === -1 ? -1 : 1, off(t.area), sizeOf(t.id)];
      const x = up ? (side > 0 ? up.x + s.into : up.x + up.w - s.into - size.w) : undefined;
      const first = (scene.hangs.get(t.area!) ?? []).map((k) => now.get(k)).find((b) => b);
      const at: Box = { ...size, x: x ?? first?.x ?? place.head.x + o.x, y: up ? up.y + up.h + s.level : first ? first.y + first.h + s.gap : place.head.y + o.y + s.below };
      if (shove(t.id, at)) return settle(t, at);
    }
    settle(t, near?.box ?? outside(t));
  };

  // ---------- what takes more room than it did ----------
  for (const id of grown) {
    const at = now.get(id)!;
    if (shove(id, at)) continue;
    // no room to make: what it would lie on finds another place, and it does itself where that is not theirs to do
    const own = scene.things.get(id)!;
    const hit = [...now].filter(([k, b]) => k !== id && meet(b, at, TIGHT));
    const theirs = hit.every(([k]) => areaOf(k) === own.area && !spots.has(k));
    if (theirs && hit.length)
      for (const [k] of hit) {
        now.delete(k);
        const other = scene.things.get(k)!;
        settle(other, find(other)?.box ?? outside(other));
      }
    else if (!spots.has(id) && hit.length) {
      now.delete(id);
      settle(own, find(own)?.box ?? outside(own));
    }
  }
  // each after what it hangs on, so that it finds it there
  const order = new Map(scene.areas.flatMap((a) => a.things).map((id, i) => [id, i]));
  come.sort((a, b) => Number(not.has(a.id)) - Number(not.has(b.id)) || (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  for (const t of come) if (!boxes.has(t.id)) enter(t);

  // ---------- what comes of it ----------
  for (const a of scene.areas) {
    const place = areas.get(a.id);
    const own = inside(a).filter((id) => touched.has(id) && !not.has(id) && !spots.has(id)).flatMap((id) => boxes.get(id) ?? []);
    if (!place) continue;
    let box = place.box;
    for (const b of own) {
      // the ground of one area never lies under another: a card that reaches around one stands beside its own
      const to = around([box, b]);
      if (![...areas].some(([k, o]) => k !== a.id && meet(o.box, to))) box = to;
    }
    areas.set(a.id, { ...place, box });
  }
  const none = { boxes, areas, heart };
  const at: Arrangement = { ...none, bounds: boundsOf(none) };
  // what is out keeps its place: it may come back
  const settled = new Map<string, Stood>([...[...was].map(([id, b]) => [id, id === HEART || scene.things.has(id) || areas.has(id) ? b : { ...b, gone: true }] as const), ...settledOf(at, scene)]);
  for (const id of not) if (!was.has(id)) settled.delete(id);
  return { at, settled };
}

/** Whether nothing of `b` stands elsewhere than in `a`. */
export function sameSettled(a: Settled | null, b: Settled): boolean {
  if (!a || a.size !== b.size) return false;
  for (const [id, n] of b) {
    const o = a.get(id);
    if (!o || Math.abs(o.x - n.x) + Math.abs(o.y - n.y) + Math.abs(o.w - n.w) + Math.abs(o.h - n.h) > 0.05 || (o.area !== undefined && o.area !== n.area)) return false;
  }
  return true;
}
