// The names laid over the design in their own size on the screen. What is looked at says its name and those of all it is
// tied to; at rest the decisions much stands on do, and the heaviest of every area, wherever their cards are too small.

import { boxToScreen, grow, toScreen } from "../../canvas/camera";
import type { Seen } from "../../canvas/Canvas";
import { roomy, type Label } from "../../canvas/labels";
import type { Box, Size, Spot } from "../../canvas/types";
import { linesOf, piecesOf, type Measure } from "../text";
import type { Arrangement, Lit, Look } from "./look";
import { saysAt, type Sizes } from "./measure";
import type { Scene, Thing } from "./scene";

/** The letters of such a name, in px of the screen, and what is around them. */
export const FAR = { size: 13, line: 17, weight: 560, x: 10, y: 4 } as const;
/** Px up to which a name stands on one line, and the most of any: a longer one ends in a sign that there is more. */
const ONE = 124;
const WIDEST = 300;
/** What the bar in the corner takes of the window. */
const BAR = { w: 340, h: 60 };
/** The id of the number that says how many names had no room. */
export const LEFT = "\u2026";

/** Its box: one line when it is short, else the narrowest one of two. */
export function farBox(name: string, measure: Measure): Size {
  const pieces = piecesOf(name, FAR.weight, measure);
  const em = (n: number) => n / FAR.size;
  const long = pieces.reduce((n, p) => n + p.width + p.space, 0) * FAR.size;
  const size = (w: number, lines: number) => ({ w: Math.ceil(w) + 2 * FAR.x + 2, h: lines * FAR.line + 2 * FAR.y });
  if (long <= ONE) return size(long + 1, 1);
  let w = Math.min(WIDEST, Math.max(ONE / 2, long / 2, ...pieces.map((p) => p.width * FAR.size + 1)));
  while (w < WIDEST && linesOf(pieces, em(w)) > 2) w += 6;
  return size(w, 2);
}
export const farBoxes = (things: Iterable<Thing>, measure: Measure): ReadonlyMap<string, Size> => new Map([...things].map((t) => [t.id, farBox(t.name, measure)]));

interface Asks {
  see: Seen;
  scene: Scene;
  at: Arrangement;
  sizes: Sizes;
  names: ReadonlyMap<string, Size>;
  look: Look;
  /** What is looked at, and how each thing stands to it. */
  eye: string | null;
  lit: ReadonlyMap<string, Lit>;
  was: ReadonlyMap<string, Spot>;
}

/** Where each name stands in the world: its middle. */
export function namesAt({ see, scene, at, sizes, names, look, eye, lit, was }: Asks): Map<string, Spot> {
  const { camera, view } = see;
  const says = (id: string) => saysAt(sizes.get(id)!, look.card, camera.z);
  const known = (id: string) => at.boxes.has(id) && sizes.has(id) && scene.things.has(id);
  const label = (id: string, rank: number, away?: number): Label => ({ id, of: at.boxes.get(id)!, ...names.get(id)!, rank, ...(away === undefined ? {} : { away }) });
  const k = Math.min(look.head.most, Math.max(look.head.least, camera.z));
  const taken: Box[] = scene.areas.flatMap((a) => {
    const place = at.areas.get(a.id);
    if (!place) return [];
    const [p, s] = [toScreen(camera, view, place.head), look.headSize(a)];
    return [{ x: place.side < 0 ? p.x - s.w * k : p.x + s.dx * k, y: p.y + s.dy * k, w: s.w * k, h: s.h * k }];
  });
  taken.push(grow(boxToScreen(camera, view, at.heart), -0.1 * at.heart.w * camera.z));
  taken.push({ x: view.insets.left, y: view.size.h - view.insets.bottom - BAR.h, ...BAR });
  const reads = (id: string) => known(id) && says(id) !== "nothing";
  const cover = (ids: Iterable<string>) => [...ids].filter(reads).map((id) => boxToScreen(camera, view, at.boxes.get(id)!));

  if (eye && known(eye)) {
    const tied = [...lit].filter(([id, how]) => id !== eye && how !== "dim" && how !== null).map(([id]) => id);
    const labels = [eye, ...tied].filter((id) => known(id) && !reads(id)).map((id) => label(id, id === eye ? 1e6 : scene.things.get(id)!.weight, id === eye ? undefined : 60));
    const all = [...taken, ...cover([eye, ...tied])];
    const got = roomy(labels, camera, view, { was, taken: all });
    if (got.size === labels.length) return got;
    // the number of those without room stands by what is looked at, and may take one more of them its place
    return roomy([...labels, { id: LEFT, of: at.boxes.get(eye)!, w: 96, h: FAR.line + 2 * FAR.y, rank: 1e6 - 1 }], camera, view, { was, taken: all });
  }
  if (eye) return new Map();
  // while one looks for something, what fits is lit and says its name
  if (lit.size) {
    const hits = [...lit].filter(([id, how]) => how !== "dim" && known(id) && !reads(id)).map(([id]) => id);
    return roomy(hits.map((id) => label(id, scene.things.get(id)!.weight, 20)), camera, view, { was, taken: [...taken, ...cover([...lit.keys()].filter((id) => lit.get(id) !== "dim"))] });
  }
  const first = new Set(scene.areas.flatMap((a) => a.things.filter(known).sort((x, y) => scene.things.get(y)!.weight - scene.things.get(x)!.weight)[0] ?? []));
  const heavy = [...scene.things.values()].filter((t) => known(t.id) && !reads(t.id) && (first.has(t.id) || t.tier === 0));
  if (!heavy.length) return new Map();
  return roomy(heavy.map((t) => label(t.id, t.weight + (first.has(t.id) ? 1e4 : 0), first.has(t.id) ? 24 : 0)), camera, view, { was, taken: [...taken, ...cover(at.boxes.keys())] });
}

/** How many of what is looked at had no room for their names. */
export const leftOut = (got: ReadonlyMap<string, Spot>, { lit, sizes, look, see }: Pick<Asks, "lit" | "sizes" | "look" | "see">): number =>
  [...lit].filter(([id, how]) => how !== "dim" && how !== null && !got.has(id) && sizes.has(id) && saysAt(sizes.get(id)!, look.card, see.camera.z) === "nothing").length;
