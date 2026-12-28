// The names laid over the design in their own size on the screen. What is looked at says its name and those of all it is
// tied to; at rest the decisions much stands on do, and the heaviest of every area, wherever their cards are too small.

import { around, boxToScreen, grow, meet, mid, toScreen, toWorld } from "../../canvas/camera";
import type { Seen } from "../../canvas/Canvas";
import { roomy, within, type Label, type Stands } from "../../canvas/labels";
import type { Box, Size, View } from "../../canvas/types";
import { linesOf, piecesOf, type Measure } from "../text";
import type { AreaPlace, Arrangement, Lit, Look } from "./look";
import { readable, saysAt, type Sizes } from "./measure";
import type { Scene, Thing } from "./scene";

/** The letters of such a name, in px of the screen, and what is around them. */
export const FAR = { size: 13, line: 17, weight: 560, x: 10, y: 4 } as const;
/** Px up to which a name stands on one line, and the most of any: a longer one ends in a sign that there is more. */
const LINE = { one: 124, most: 300 };
/** For one who has larger letters all of it grows. */
export const farType = (letters: number) => ({ ...FAR, size: FAR.size * letters, line: Math.round(FAR.line * letters) });
/** Px of the screen a number at an area's name takes. */
const MARKED = { w: 92, h: 18 };
/** What the bar in the corner takes of the window. */
const BAR = { w: 340, h: 60 };
/** The id of the bar at what is picked. */
export const OWN = "\u2026own";
/** The id of the number that says how many names had no room. */
export const LEFT = "\u2026";

/** Its box: one line when it is short, else the narrowest one of two, and the one line it may also stand on (`or`). */
export function farBox(name: string, measure: Measure, letters = 1): FarBox {
  const [ONE, WIDEST, FAR] = [LINE.one * letters, LINE.most * letters, farType(letters)];
  const pieces = piecesOf(name, FAR.weight, measure);
  const em = (n: number) => n / FAR.size;
  const long = pieces.reduce((n, p) => n + p.width + p.space, 0) * FAR.size;
  const size = (w: number, lines: number): Size => ({ w: Math.ceil(w) + 2 * FAR.x + 2, h: lines * FAR.line + 2 * FAR.y });
  if (long <= ONE) return size(long + 1, 1);
  let w = Math.min(WIDEST, Math.max(ONE / 2, long / 2, ...pieces.map((p) => p.width * FAR.size + 1)));
  while (w < WIDEST && linesOf(pieces, em(w)) > 2) w += 6;
  return { ...size(w, 2), ...(long < WIDEST ? { or: size(long + 1, 1) } : {}) };
}
export type FarBox = Size & { or?: Size };
export const farBoxes = (things: Iterable<Thing>, measure: Measure, letters = 1): ReadonlyMap<string, FarBox> => new Map([...things].map((t) => [t.id, farBox(t.name, measure, letters)]));

/** Areas in the window up to which each says one name of its own; with more, their own names are enough to read. */
export const FEW = 8;
/** Names of what is tied to the one looked at: the nearest ones; the rest are light, a line and a number. */
export const NEAREST = 3;
/** Px of the screen below an area's cards that are still its row. */
const ROW = 14;

interface Asks {
  see: Seen;
  scene: Scene;
  at: Arrangement;
  sizes: Sizes;
  names: ReadonlyMap<string, FarBox>;
  /** The areas with a number over their name. */
  marked: ReadonlyMap<string, number>;
  look: Look;
  /** What is looked at, and how each thing stands to it. */
  eye: string | null;
  lit: ReadonlyMap<string, Lit>;
  was: ReadonlyMap<string, Stands>;
  /** What was just made or changed, when it is little: it says its name first. */
  fresh?: ReadonlySet<string>;
  /** What asks to be looked at: it no longer fits what was changed, it clashes, or her question is about it. */
  asks?: ReadonlySet<string>;
  /** The card the keyboard is on. */
  here?: string | null;
  /** The bar at what is picked, a card or an area, and its size: it has its place before any name. */
  own: { id: string; size: Size } | null;
  /** How much larger than usual the person has the letters. */
  letters?: number;
}

/** To which side of its place an area's name goes on the screen: -1 to the left. */
export const headSide = (look: Pick<Look, "sided">, { side }: AreaPlace, flip = false): 1 | -1 => ((!!look.sided && side < 0) === flip ? 1 : -1);

/** Px between the bar and what it is at. */
const OFF = 8;
/** Where the bar stands on the screen: at a side of `own` where it covers nothing (`all`), and next where it covers no name
 *  (`names`). What is larger than the window has it at the window's edge; where that is full too, it stands at its own over
 *  another area's name, but not over what is in `never`. */
function barAt(own: Box, { w, h }: Size, view: View, all: readonly Box[], names: readonly Box[], never: readonly Box[]): Box {
  const { size, insets: i } = view;
  const m = mid(own);
  const at = (x: number, y: number): Box => ({ x, y, w, h });
  const [under, over] = [own.y + own.h + OFF, own.y - h - OFF];
  const beside = [at(m.x - w / 2, under), at(m.x - w / 2, over), at(own.x, under), at(own.x + own.w - w, under), at(own.x, over), at(own.x + own.w - w, over), at(own.x + own.w + OFF, m.y - h / 2), at(own.x - w - OFF, m.y - h / 2)].map((b) => within(b, view));
  const middle = Math.max(i.left, Math.min(size.w - i.right - w, m.x - w / 2));
  const edges = [at(middle, size.h - i.bottom - h - BAR.h - OFF), at(middle, i.top + 2 * OFF)].map((b) => within(b, view));
  const free = (b: Box, of: readonly Box[]) => !of.some((o) => meet(o, b, 2));
  return beside.find((b) => free(b, [own, ...all])) ?? beside.find((b) => free(b, [own, ...names])) ?? edges.find((b) => free(b, all)) ?? beside.find((b) => free(b, [own, ...never])) ?? edges[0]!;
}

type Heads = Pick<Asks, "see" | "scene" | "at" | "marked" | "look" | "letters">;
/** What every area's name covers of the screen: far away it is larger than its room in the world. */
export function headsAt({ see: { camera, view }, scene, at, marked, look, letters = 1 }: Heads): Map<string, Box> {
  const k = Math.min(look.head.most, Math.max(look.head.least, camera.z));
  return new Map(
    scene.areas.flatMap((a) => {
      const place = at.areas.get(a.id);
      if (!place) return [];
      const [p, s] = [toScreen(camera, view, place.head), look.headSize(a, place.box.w * Math.min(1, camera.z / k))];
      const [over, more] = !marked.has(a.id) ? [0, 0] : look.brim === "beside" ? [0, MARKED.w * letters] : [MARKED.h * letters, 0];
      const left = headSide(look, place, view.flip) < 0;
      return [[a.id, { x: left ? p.x - (s.w + s.dx) * k - more : p.x + s.dx * k, y: p.y + s.dy * k - over, w: s.w * k + more, h: s.h * k + over }] as const];
    }),
  );
}

/** How many areas the window holds from here, wherever one stands: the nearer, the fewer. */
const areasIn = ({ camera: { z }, view: { size, insets: i } }: Seen, { areas, bounds }: Arrangement): number =>
  areas.size * Math.min(1, (size.w - i.left - i.right) / z / bounds.w) * Math.min(1, (size.h - i.top - i.bottom) / z / bounds.h);

/** Whose names lie over the cards at rest where a look is calm: in each area the heaviest of what asks to be looked at. While
 *  few areas are in the window, one that asks for nothing and says no name by itself has its heaviest, and an idea has its own. */
export function calmNames({ see, scene, at, asks }: Pick<Asks, "see" | "scene" | "at" | "asks">, reads: (id: string) => boolean): string[] {
  const few = areasIn(see, at) <= FEW + 0.01;
  const ideas = few ? [...scene.things.values()].filter((t) => t.kind === "idea" && at.boxes.has(t.id) && !reads(t.id)).map((t) => t.id) : [];
  const ofAreas = scene.areas.flatMap((a) => {
    const own = a.things.filter((id) => at.boxes.has(id)).sort((x, y) => scene.things.get(y)!.weight - scene.things.get(x)!.weight);
    const waits = own.find((id) => asks?.has(id));
    if (waits) return reads(waits) ? [] : [waits];
    return few && own.length && !own.some(reads) ? [own[0]!] : [];
  });
  return [...ofAreas, ...ideas];
}

/** Where each name stands in the world: its middle. */
export function namesAt({ see, scene, at, sizes, names, look, marked, eye, lit, was, own, fresh, asks, here, letters = 1 }: Asks): Map<string, Stands> {
  const { camera, view } = see;
  const says = (id: string) => saysAt(sizes.get(id)!, camera.z, readable(letters));
  const known = (id: string) => at.boxes.has(id) && sizes.has(id) && scene.things.has(id);
  const lands = scene.areas.flatMap((a) => (at.areas.has(a.id) ? [{ id: a.id, box: boxToScreen(camera, view, at.areas.get(a.id)!.box) }] : []));
  // a name over another area's things would be read as one of them
  const label = (id: string, rank: number, away?: number): Label => {
    const area = scene.things.get(id)!.area;
    return { id, home: lands.find((l) => l.id === area)?.box, shuns: lands.filter((l) => l.id !== area).map((l) => l.box), of: at.boxes.get(id)!, ...names.get(id)!, rank, ...(away === undefined ? {} : { away }) };
  };
  const heads = headsAt({ see, scene, at, marked, look, letters });
  const taken: Box[] = [...heads.values()];
  taken.push(grow(boxToScreen(camera, view, at.heart), -0.1 * Math.min(at.heart.w, at.heart.h) * camera.z));
  const bar = { w: BAR.w * letters, h: BAR.h };
  taken.push({ x: view.flip ? view.size.w - view.insets.right - bar.w : view.insets.left, y: view.size.h - view.insets.bottom - bar.h, ...bar });
  const reads = (id: string) => known(id) && says(id) !== "nothing";
  const cover = (ids: Iterable<string>) => [...ids].filter(reads).map((id) => boxToScreen(camera, view, at.boxes.get(id)!));

  const out = new Map<string, Stands>();
  if (own) {
    const stood = heads.get(own.id) ?? (known(own.id) ? boxToScreen(camera, view, at.boxes.get(own.id)!) : null);
    if (stood) {
      // a card too small to say its name has it laid over it
      const name = known(own.id) && !reads(own.id) ? names.get(own.id)! : null;
      const box = name ? around([stood, { x: stood.x + (stood.w - name.w) / 2, y: stood.y + (stood.h - name.h) / 2, w: name.w, h: name.h }]) : stood;
      const spot = barAt(box, own.size, view, [...taken, ...cover([...at.boxes.keys()].filter((id) => id !== own.id))], taken, [...taken.slice(heads.size), ...[...heads].flatMap(([a, b]) => (a === (scene.things.get(own.id)?.area ?? own.id) ? [b] : []))]);
      out.set(OWN, { ...toWorld(camera, view, mid(spot)), w: spot.w, h: spot.h });
      taken.push(spot);
    }
  }
  const besides = (got: Map<string, Stands>) => new Map([...out, ...got]);

  let screen: ReadonlyMap<string, Box> | null = null;
  const cards = () => (screen ??= new Map([...at.boxes].map(([id, b]) => [id, boxToScreen(camera, view, b)])));
  /** A name that stands in the row of its own area or not at all: over none of another one's cards, nor one that asks. An
   *  idea is in no row: its name lies on its card, and on free ground around it. */
  const inRow = (id: string, rank: number): Label => {
    const area = scene.things.get(id)!.area;
    const clear = [...cards()].filter(([t]) => t !== id && (!area || scene.things.get(t)?.area !== area || asks?.has(t))).map(([, b]) => b);
    const own = { id, of: at.boxes.get(id)!, ...names.get(id)!, rank, fine: true, clear };
    if (!area) return { ...own, away: 0 };
    const row = around(scene.areas.find((a) => a.id === area)!.things.flatMap((t) => cards().get(t) ?? []));
    return { ...own, inside: { ...row, h: row.h + ROW } };
  };
  /** The name of what is looked at, those of the nearest it is tied to, and how many more there are. */
  const nearestNamed = (eye: string, mute: readonly string[]) => {
    const from = mid(at.boxes.get(eye)!);
    const way = (id: string) => Math.hypot(mid(at.boxes.get(id)!).x - from.x, mid(at.boxes.get(id)!).y - from.y);
    const near = [...mute].sort((a, b) => way(a) - way(b)).slice(0, NEAREST);
    const all = [...taken, ...cover([eye, ...lit.keys()].filter((id) => lit.get(id) !== "dim"))];
    const self = reads(eye) ? [] : [{ ...label(eye, 1e6), fine: true }];
    const labels = [...self, ...near.map((id, i) => inRow(id, near.length - i))];
    const left: Label = { id: LEFT, of: at.boxes.get(eye)!, w: 96 * letters, h: Math.round(FAR.line * letters) + 2 * FAR.y, rank: 1e5, fine: true };
    let got = roomy(labels, camera, view, { was, taken: all });
    if (mute.some((id) => !got.has(id))) got = roomy([...labels, left], camera, view, { was, taken: all });
    return got;
  };

  if (eye && known(eye)) {
    const tied = [...lit].filter(([id, how]) => id !== eye && how !== "dim" && how !== null).map(([id]) => id);
    if (look.calm) return besides(nearestNamed(eye, tied.filter((id) => known(id) && !reads(id))));
    const labels = [eye, ...tied].filter((id) => known(id) && !reads(id)).map((id) => label(id, id === eye ? 1e6 : scene.things.get(id)!.weight, id === eye ? undefined : 60));
    const all = [...taken, ...cover([eye, ...tied])];
    const got = roomy(labels, camera, view, { was, taken: all });
    if (got.size === labels.length) return besides(got);
    // the number of those without room stands by what is looked at, and may take one more of them its place
    return besides(roomy([...labels, { id: LEFT, of: at.boxes.get(eye)!, w: 96 * letters, h: Math.round(FAR.line * letters) + 2 * FAR.y, rank: 1e6 - 1 }], camera, view, { was, taken: all }));
  }
  if (eye) return out;
  // while one looks for something, what fits is lit and says its name
  if (lit.size) {
    const hits = [...lit].filter(([id, how]) => how !== "dim" && known(id) && !reads(id)).map(([id]) => id);
    return besides(roomy(hits.map((id) => label(id, scene.things.get(id)!.weight, 20)), camera, view, { was, taken: [...taken, ...cover([...lit.keys()].filter((id) => lit.get(id) !== "dim"))] }));
  }
  if (look.calm) {
    const heavy = calmNames({ see, scene, at, asks }, reads);
    const named = [...(fresh ?? []), ...(here ? [here] : [])].filter((id) => known(id) && !reads(id));
    const rows = heavy.filter((id) => known(id) && !named.includes(id)).map((id) => inRow(id, scene.things.get(id)!.weight));
    return besides(roomy([...named.map((id) => label(id, 2e4 + (id === here ? 1 : 0), 60)).map((l) => ({ ...l, fine: true })), ...rows], camera, view, { was, taken: [...taken, ...cover(at.boxes.keys())] }));
  }
  const first = new Set(scene.areas.flatMap((a) => a.things.filter(known).sort((x, y) => scene.things.get(y)!.weight - scene.things.get(x)!.weight)[0] ?? []));
  const heavy = [...scene.things.values()].filter((t) => known(t.id) && !reads(t.id) && (first.has(t.id) || t.tier === 0 || t.kind === "idea" || fresh?.has(t.id)));
  if (!heavy.length) return out;
  return besides(roomy(heavy.map((t) => label(t.id, t.weight + (fresh?.has(t.id) ? 2e4 : first.has(t.id) ? 1e4 : t.kind === "idea" ? 5e3 : 0), first.has(t.id) || fresh?.has(t.id) ? 60 : 0)), camera, view, { was, taken: [...taken, ...cover(at.boxes.keys())] }));
}

/** How many of what is looked at had no room for their names. */
export const leftOut = (got: ReadonlyMap<string, unknown>, { lit, sizes, see, letters = 1 }: Pick<Asks, "lit" | "sizes" | "see" | "letters">): number =>
  [...lit].filter(([id, how]) => how !== "dim" && how !== null && !got.has(id) && sizes.has(id) && saysAt(sizes.get(id)!, see.camera.z, readable(letters)) === "nothing").length;
