// What an answer, an idea or an offer of hers would do, as places on the ground: what would come stands on free ground as
// large as it will be, and nothing that stands moves for it. A new area takes the shape the look will give it, so that it
// becomes real where it was shown. Pure.

import type { Lab, LabArea, LabPoint } from "../../../../lib/contract";
import { around, mid } from "../../../canvas/camera";
import type { Box, Size, Spot } from "../../../canvas/types";
import type { Arrangement, AreaPlace, Look } from "../../map/look";
import { measureCard, type Measured } from "../../map/measure";
import type { Spots } from "../../map/place";
import { sceneOf, type Area, type Scene, type Thing } from "../../map/scene";
import type { Settled, Stood } from "../../map/stand";
import { linesOf, piecesOf, type Measure } from "../../text";
import { reachOf } from "../reach";
import type { Would } from "../would";
import { freeFirst, isFree, type Ground } from "./free";
import { cornerOf, farthest, inFront, nameOn, standing } from "./lines";

export interface GhostCard {
  id: string;
  /** new: it would come; moved: it would stand here; changed: other words, where it stands. */
  how: "new" | "moved" | "changed";
  thing: Thing;
  box: Box;
  measured: Measured;
}
export interface Ghosts {
  cards: readonly GhostCard[];
  /** `whole`: its ground with its name. */
  areas: readonly { area: Area; place: AreaPlace; whole: Box }[];
  /** What would go, what would have to be looked at again, and what would stand in another area. */
  outs: readonly string[];
  again: readonly string[];
  clashes: Would["clashes"];
  /** What would rest on what. */
  links: Would["links"];
  /** The cards that would have to be looked at again, measured. */
  sizes: ReadonlyMap<string, Measured>;
  /** Everything it is about, on the ground: for flights and for marks at the edge. */
  boxes: ReadonlyMap<string, Box>;
  /** Nothing of the design would change. */
  none: boolean;
}

/** The design as it would be. */
export function wouldBe(lab: Lab, would: Would): Lab {
  const areas: LabArea[] = [...lab.areas, ...would.areas.map((a) => ({ id: a.id, name: a.name, about: "", state: "kept" as const, hue: 40 }))];
  const here = new Set(areas.map((a) => a.id));
  const loose = new Set(would.unlinks.map((l) => `${l.point}>${l.on}`));
  const points: LabPoint[] = [
    ...lab.points.filter((p) => !would.outs.has(p.id)).map((p) => ({ ...p, name: would.changes.get(p.id) ?? p.name, text: would.texts.get(p.id) ?? p.text, area: would.moves.get(p.id) ?? p.area })),
    ...would.adds.filter((a) => here.has(a.area)).map((a) => ({ id: a.id, area: a.area, name: a.name, text: a.text, state: "kept" as const, origin: "athena" as const, at_rev: lab.rev })),
  ];
  return { ...lab, areas, points, links: [...lab.links.filter((l) => !loose.has(`${l.point}>${l.on}`)), ...would.links.map((l) => ({ ...l, why: "" }))] };
}

/** A text cut to `most` lines at the end of a word, and a sign that it goes on. */
export function cutTo(text: string, most: number, wide: number, weight: number, measure: Measure): string {
  const fits = (s: string) => linesOf(piecesOf(s, weight, measure), wide) <= most;
  if (fits(text)) return text;
  const words = text.split(/\s+/);
  let [low, high] = [0, words.length];
  while (low < high - 1) {
    const n = (low + high) >> 1;
    if (fits(`${words.slice(0, n).join(" ").replace(/[\s,;:.–-]+$/, "")}…`)) low = n;
    else high = n;
  }
  return low && most > 0 ? `${words.slice(0, low).join(" ").replace(/[\s,;:.–-]+$/, "")}…` : "";
}

/** New words on a card that keeps its size: what has no room is cut with a sign, and stands whole in the answer. */
function onCard(t: Thing, box: Size, look: Look, measure: Measure): { thing: Thing; measured: Measured } {
  const { pad, gap, foot } = look.card;
  const text = look.card.text[t.tier];
  const own = measureCard(t, look.card, measure);
  if (own.h <= box.h) return { thing: t, measured: { ...own, h: box.h } };
  const name = look.card.name[t.tier];
  const wide = box.w - 2 * pad.x;
  const left = Math.floor((box.h - 2 * pad.y - foot - own.lines * name.line - gap) / text.line);
  const thing = { ...t, text: cutTo(t.text, left, wide / text.size, text.weight, measure) };
  return { thing, measured: { ...measureCard(thing, look.card, measure), h: box.h } };
}

/** Px of the world the frame of a new area leaves at both sides of its name. */
const NUMBER = 40;
const NOTHING: ReadonlySet<string> = new Set();

/** `taken`: what stands on the ground already and is no part of the design, as her question's card. `was`: where ghosts of
 *  the same names stood a moment ago; those that still stand well stay. */
export function ghostsOf(lab: Lab, would: Would, look: Look, measure: Measure, at: Arrangement, scene: Scene, taken: readonly Box[] = [], was?: Ghosts | null): Ghosts {
  const settle = (ground: Ground, near: Box, size: Size, stood: Box | undefined): Box =>
    stood && Math.abs(stood.w - size.w) < 1 && Math.abs(stood.h - size.h) < 1 && isFree(ground, stood) ? stood : freeFirst(ground, near, size, front);
  const then = wouldBe(lab, would);
  const next = sceneOf(then, reachOf(then));
  const sizeOf = (id: string) => measureCard(next.things.get(id)!, look.card, measure);
  const front = inFront(look, at);
  const cards: GhostCard[] = [];
  const areas: { area: Area; place: AreaPlace; whole: Box }[] = [];
  const put: Box[] = [...taken, cornerOf(look, at)];
  const boxes = new Map<string, Box>();
  const fresh = new Set(would.areas.map((a) => a.id));

  // ---- new areas, in the shape the look will give them
  if (fresh.size) {
    const sizes = new Map([...next.things.keys()].map((id) => [id, sizeOf(id)]));
    // ideas stand outside of all areas: the canvas puts them there, not the look
    const later = look.arrange({ ...next, things: new Map([...next.things].filter(([, t]) => t.kind !== "idea")) }, sizes);
    for (const area of next.areas) {
      const place = fresh.has(area.id) ? later.areas.get(area.id) : undefined;
      if (!place) continue;
      const block = { place, own: area.things.flatMap((id) => (later.boxes.has(id) ? [[id, later.boxes.get(id)!] as const] : [])) };
      const name = nameOn(look, area, place, farthest(look, at));
      // its number stands a little beyond what the look says its name takes
      const whole = around([place.box, { ...name, x: name.x - NUMBER, w: name.w + 2 * NUMBER }, ...block.own.map(([, b]) => b)]);
      const to = settle(standing(look, scene, at, NOTHING, undefined, put), whole, whole, was?.areas.find((a) => a.area.name === area.name)?.whole);
      const by: Spot = { x: to.x - whole.x, y: to.y - whole.y };
      const shift = (b: Box): Box => ({ ...b, x: b.x + by.x, y: b.y + by.y });
      // where a name has a side, what hangs from it goes away from the middle
      const out = mid(to).x < mid(at.heart).x ? -1 : 1;
      const { place: is, own } = place.side && place.side !== out ? turned(whole, block.place, block.own) : block;
      areas.push({ area, whole: to, place: { ...is, box: shift(is.box), head: { x: is.head.x + by.x, y: is.head.y + by.y } } });
      boxes.set(area.id, to);
      put.push(to);
      for (const [id, b] of own) {
        cards.push({ id, how: would.moves.has(id) ? "moved" : "new", thing: next.things.get(id)!, box: shift(b), measured: sizes.get(id)! });
        boxes.set(id, shift(b));
      }
    }
  }

  // ---- what comes into an area that is there: beside what it rests on, else what rests on it, else what stands there
  const comes = [...would.adds.map((a) => a.id), ...[...would.moves].filter(([id, to]) => scene.things.get(id)?.area !== to).map(([id]) => id)];
  for (const id of comes) {
    const thing = next.things.get(id);
    if (!thing?.area || boxes.has(id)) continue;
    const place = at.areas.get(thing.area);
    const measured = sizeOf(id);
    const tied = (ids: string[]) => ids.flatMap((k) => (next.things.get(k)?.area === thing.area ? (boxes.get(k) ?? at.boxes.get(k) ?? []) : []));
    const on = tied(next.ties.filter((t) => t.from === id).map((t) => t.to));
    const by = on.length ? on : tied(next.ties.filter((t) => t.to === id).map((t) => t.from));
    const near = by[0] ?? place?.box ?? at.heart;
    const box = settle(standing(look, scene, at, new Set([thing.area]), undefined, put), near, measured, was?.cards.find((c) => c.thing.name === thing.name && c.how !== "changed")?.box);
    cards.push({ id, how: would.moves.has(id) ? "moved" : "new", thing, box, measured });
    boxes.set(id, box);
    put.push(box);
  }

  // ---- other words, on the card itself
  for (const id of would.changes.keys()) {
    const [thing, box] = [next.things.get(id), at.boxes.get(id)];
    if (!thing || !box || boxes.has(id)) continue;
    // as large as it stands, though more may rest on it then
    const now = scene.things.get(id)!;
    cards.push({ id, how: "changed", box, ...onCard({ ...thing, tier: now.tier, weight: now.weight, state: now.state }, box, look, measure) });
    boxes.set(id, box);
  }
  const here = (ids: Iterable<string>) => [...ids].filter((id) => at.boxes.has(id));
  const [outs, again] = [here(would.outs), here(would.again)];
  for (const id of [...outs, ...again]) if (!boxes.has(id)) boxes.set(id, at.boxes.get(id)!);
  return { cards, areas, outs, again, clashes: would.clashes.filter((c) => (boxes.has(c.a) || at.boxes.has(c.a)) && (boxes.has(c.b) || at.boxes.has(c.b))), links: would.links, sizes: new Map(again.map((id) => [id, measureCard(scene.things.get(id)!, look.card, measure)])), boxes, none: would.none };
}

/** The other way round, within the room it takes: a name goes to the other end, and what hangs from it with it. */
function turned(whole: Box, place: AreaPlace, own: readonly (readonly [string, Box])[]): { place: AreaPlace; own: (readonly [string, Box])[] } {
  const over = (x: number, w = 0) => 2 * whole.x + whole.w - x - w;
  return { place: { box: { ...place.box, x: over(place.box.x, place.box.w) }, head: { x: over(place.head.x), y: place.head.y }, side: place.side < 0 ? 1 : -1 }, own: own.map(([id, b]) => [id, { ...b, x: over(b.x, b.w) }] as const) };
}

/** Where what was a ghost stands now that it is real: `added` is what is new, under the ids the design gave it. A name
 *  finds its own, and of two alike each takes the one that comes in its turn. An area stands there with its name and all
 *  that is in it. */
export function becomes(ghosts: Pick<Ghosts, "cards" | "areas">, lab: Lab, added: readonly string[]): Map<string, Stood> {
  const out = new Map<string, Stood>();
  const fresh = new Set(added);
  const find = (rows: readonly { id: string; name: string }[], id: string, name: string) => {
    const left = rows.filter((r) => fresh.has(r.id) && !out.has(r.id));
    return left.find((r) => r.id === id && r.name === name) ?? left.find((r) => r.name === name);
  };
  for (const { area, place } of ghosts.areas) {
    const real = find(lab.areas, area.id, area.name);
    if (real) out.set(real.id, { ...place.box, head: place.head });
  }
  for (const c of ghosts.cards) {
    if (c.how === "changed") continue;
    const real = c.how === "moved" ? { id: c.id } : find(lab.points, c.id, c.thing.name);
    const point = real && lab.points.find((p) => p.id === real.id);
    if (point) out.set(point.id, { ...c.box, area: point.area });
  }
  return out;
}

/** The same places as the table keeps them: beside what the person moved, so counted from where an area stood before it was
 *  carried. */
export function keptAs(stood: ReadonlyMap<string, Stood>, settled: Settled, spots: Spots): Settled {
  const out = new Map(settled);
  for (const [id, b] of stood) {
    const [to, from] = [b.area ? spots.get(b.area) : undefined, b.area ? settled.get(b.area)?.head : undefined];
    out.set(id, to && from ? { ...b, x: b.x - to.x + from.x, y: b.y - to.y + from.y } : b);
  }
  return out;
}
