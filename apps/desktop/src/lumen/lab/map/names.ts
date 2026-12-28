// The names laid over the design in their own size on the screen. What is looked at says its name and those of all it is
// tied to; at rest the decisions much stands on do, and the heaviest of every area, wherever their cards are too small.

import { around, boxToScreen, grow, toScreen, toWorld } from "../../canvas/camera";
import type { Seen } from "../../canvas/Canvas";
import { roomy, type Label, type Stands } from "../../canvas/labels";
import type { Box, Size } from "../../canvas/types";
import { linesOf, piecesOf, type Measure } from "../text";
import type { Arrangement, Lit, Look } from "./look";
import { saysAt, type Sizes } from "./measure";
import type { Scene, Thing } from "./scene";

/** The letters of such a name, in px of the screen, and what is around them. */
export const FAR = { size: 13, line: 17, weight: 560, x: 10, y: 4 } as const;
/** Px up to which a name stands on one line, and the most of any: a longer one ends in a sign that there is more. */
const ONE = 124;
const WIDEST = 300;
/** Px of the screen a number at an area's name takes. */
const MARKED = { w: 92, h: 18 };
/** What the bar in the corner takes of the window. */
const BAR = { w: 340, h: 60 };
/** The id of the bar at what is picked. */
export const OWN = "\u2026own";
/** The id of the number that says how many names had no room. */
export const LEFT = "\u2026";

/** Its box: one line when it is short, else the narrowest one of two, and the one line it may also stand on (`or`). */
export function farBox(name: string, measure: Measure): FarBox {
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
export const farBoxes = (things: Iterable<Thing>, measure: Measure): ReadonlyMap<string, FarBox> => new Map([...things].map((t) => [t.id, farBox(t.name, measure)]));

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
  /** The bar at what is picked, a card or an area, and its size: it has its place before any name. */
  own: { id: string; size: Size } | null;
}

/** Where each name stands in the world: its middle. */
export function namesAt({ see, scene, at, sizes, names, look, marked, eye, lit, was, own }: Asks): Map<string, Stands> {
  const { camera, view } = see;
  const says = (id: string) => saysAt(sizes.get(id)!, camera.z);
  const known = (id: string) => at.boxes.has(id) && sizes.has(id) && scene.things.has(id);
  const lands = scene.areas.flatMap((a) => (at.areas.has(a.id) ? [{ id: a.id, box: boxToScreen(camera, view, at.areas.get(a.id)!.box) }] : []));
  // a name over another area's things would be read as one of them
  const label = (id: string, rank: number, away?: number): Label => ({ id, shuns: lands.filter((l) => l.id !== scene.things.get(id)!.area).map((l) => l.box), of: at.boxes.get(id)!, ...names.get(id)!, rank, ...(away === undefined ? {} : { away }) });
  const k = Math.min(look.head.most, Math.max(look.head.least, camera.z));
  const heads = new Map<string, Box>();
  const taken: Box[] = scene.areas.flatMap((a) => {
    const place = at.areas.get(a.id);
    if (!place) return [];
    const [p, s] = [toScreen(camera, view, place.head), look.headSize(a, place.box.w * Math.min(1, camera.z / k))];
    const [over, more] = !marked.has(a.id) ? [0, 0] : look.brim === "beside" ? [0, MARKED.w] : [MARKED.h, 0];
    const head = { x: place.side < 0 ? p.x - s.w * k - more : p.x + s.dx * k, y: p.y + s.dy * k - over, w: s.w * k + more, h: s.h * k + over };
    heads.set(a.id, head);
    return [head];
  });
  taken.push(grow(boxToScreen(camera, view, at.heart), -0.1 * Math.min(at.heart.w, at.heart.h) * camera.z));
  taken.push({ x: view.insets.left, y: view.size.h - view.insets.bottom - BAR.h, ...BAR });
  const reads = (id: string) => known(id) && says(id) !== "nothing";
  const cover = (ids: Iterable<string>) => [...ids].filter(reads).map((id) => boxToScreen(camera, view, at.boxes.get(id)!));

  const out = new Map<string, Stands>();
  if (own) {
    const stood = heads.get(own.id) ?? (known(own.id) ? boxToScreen(camera, view, at.boxes.get(own.id)!) : null);
    if (stood) {
      // a card too small to say its name has it laid over it
      const name = known(own.id) && !reads(own.id) ? names.get(own.id)! : null;
      const box = name ? around([stood, { x: stood.x + (stood.w - name.w) / 2, y: stood.y + (stood.h - name.h) / 2, w: name.w, h: name.h }]) : stood;
      const corner = toWorld(camera, view, { x: box.x, y: box.y });
      const of: Label = { id: OWN, of: { ...corner, w: box.w / camera.z, h: box.h / camera.z }, ...own.size, rank: 1e9 };
      // over no other card one can read, where there is such a place near; else over none that is tied to it
      const more = [cover(at.boxes.keys()), cover([own.id]), []].map((c) => [...taken, ...c, box]);
      for (const [i, taken] of more.entries()) {
        const got = roomy([{ ...of, ...(i < 2 ? { away: 90 } : {}) }], camera, view, { taken });
        if (!got.size) continue;
        out.set(OWN, got.get(OWN)!);
        break;
      }
      const stands = out.get(OWN);
      if (stands) {
        const p = toScreen(camera, view, stands);
        taken.push({ x: p.x - stands.w / 2, y: p.y - stands.h / 2, w: stands.w, h: stands.h });
      }
    }
  }
  const besides = (got: Map<string, Stands>) => new Map([...out, ...got]);

  if (eye && known(eye)) {
    const tied = [...lit].filter(([id, how]) => id !== eye && how !== "dim" && how !== null).map(([id]) => id);
    const labels = [eye, ...tied].filter((id) => known(id) && !reads(id)).map((id) => label(id, id === eye ? 1e6 : scene.things.get(id)!.weight, id === eye ? undefined : 60));
    const all = [...taken, ...cover([eye, ...tied])];
    const got = roomy(labels, camera, view, { was, taken: all });
    if (got.size === labels.length) return besides(got);
    // the number of those without room stands by what is looked at, and may take one more of them its place
    return besides(roomy([...labels, { id: LEFT, of: at.boxes.get(eye)!, w: 96, h: FAR.line + 2 * FAR.y, rank: 1e6 - 1 }], camera, view, { was, taken: all }));
  }
  if (eye) return out;
  // while one looks for something, what fits is lit and says its name
  if (lit.size) {
    const hits = [...lit].filter(([id, how]) => how !== "dim" && known(id) && !reads(id)).map(([id]) => id);
    return besides(roomy(hits.map((id) => label(id, scene.things.get(id)!.weight, 20)), camera, view, { was, taken: [...taken, ...cover([...lit.keys()].filter((id) => lit.get(id) !== "dim"))] }));
  }
  const first = new Set(scene.areas.flatMap((a) => a.things.filter(known).sort((x, y) => scene.things.get(y)!.weight - scene.things.get(x)!.weight)[0] ?? []));
  const heavy = [...scene.things.values()].filter((t) => known(t.id) && !reads(t.id) && (first.has(t.id) || t.tier === 0 || t.kind === "idea"));
  if (!heavy.length) return out;
  return besides(roomy(heavy.map((t) => label(t.id, t.weight + (first.has(t.id) ? 1e4 : t.kind === "idea" ? 5e3 : 0), first.has(t.id) ? 60 : 0)), camera, view, { was, taken: [...taken, ...cover(at.boxes.keys())] }));
}

/** How many of what is looked at had no room for their names. */
export const leftOut = (got: ReadonlyMap<string, unknown>, { lit, sizes, see }: Pick<Asks, "lit" | "sizes" | "see">): number =>
  [...lit].filter(([id, how]) => how !== "dim" && how !== null && !got.has(id) && sizes.has(id) && saysAt(sizes.get(id)!, see.camera.z) === "nothing").length;
