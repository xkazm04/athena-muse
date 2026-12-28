// The place of her question on the ground, and of the few words that have none of their own there: names of what is too
// far away to be read, and reasons. All of it stands on free ground. Pure.

import type { LabAsk } from "../../../../lib/contract";
import { grow, meet, mid } from "../../../canvas/camera";
import type { Box, Size } from "../../../canvas/types";
import type { Arrangement, Look } from "../../map/look";
import { READABLE } from "../../map/measure";
import type { Scene } from "../../map/scene";
import { linesOf, piecesOf, type Measure } from "../../text";
import { free, freeFirst, isFree } from "./free";
import { cutTo } from "./ghosts";
import { cornerOf, covered, farthest, inFront, standing } from "./lines";

/** Her question as a card of the world: its letters are read from 40 % on. */
export const ASK = { wide: 640, pad: 34, head: 30, headLine: 40, size: 36, line: 44, weight: 600, gap: 10 };
/** The sign that stands for it from further away, in px of the screen. */
export const SIGN: Size = { w: 132, h: 30 };
export const asksAt = (z: number): boolean => ASK.head * z >= READABLE - 0.05;

export interface Asked {
  /** The ground it has for itself, and the card in it. */
  room: Box;
  card: Box;
  /** What it would decide, on the ground. */
  to: readonly Box[];
}

/** What a question touches, where it stands: cards, and the names of areas. */
export function touched(ask: Pick<LabAsk, "touches">, at: Arrangement): Box[] {
  return ask.touches.flatMap((id) => {
    const area = at.areas.get(id);
    return at.boxes.get(id) ?? (area ? { ...area.head, w: 1, h: 1 } : []);
  });
}

/** Where her question stands: beside the one it touches that stands in the midst of the others, or beside the middle when
 *  it touches nothing there is. `was`: where it stood; it stays while that is still free. */
export function askedAt(ask: LabAsk, look: Look, scene: Scene, at: Arrangement, measure: Measure, was?: Box): Asked {
  const lines = linesOf(piecesOf(ask.ask, ASK.weight, measure), (ASK.wide - 2 * ASK.pad) / ASK.size);
  const h = 2 * ASK.pad + ASK.headLine + ASK.gap + lines * ASK.line;
  const z = farthest(look, at);
  const size = { w: Math.max(ASK.wide, SIGN.w / z), h: Math.max(h, SIGN.h / z) };
  const to = touched(ask, at);
  const far = (b: Box) => to.reduce((n, o) => n + Math.hypot(mid(o).x - mid(b).x, mid(o).y - mid(b).y), 0);
  const near = [...to].sort((a, b) => far(a) - far(b))[0] ?? at.heart;
  const own = new Set(scene.areas.filter((a) => ask.touches.includes(a.id) || a.things.some((id) => ask.touches.includes(id))).map((a) => a.id));
  const ground = standing(look, scene, at, own, undefined, [cornerOf(look, at)]);
  const room = was && was.w >= size.w && was.h >= size.h && isFree(ground, was) ? was : freeFirst(ground, near, size, inFront(look, at));
  const m = mid(room);
  return { room, card: { x: m.x - ASK.wide / 2, y: m.y - h / 2, w: ASK.wide, h }, to };
}

/** The sign that stands for it from further away, in the world at this zoom: in the midst of its room, or as near to it as
 *  there is no name the canvas lays there, and in the window as long as something it touches is. `was`: where it stood at this zoom. */
export function signAt(asked: Asked, ask: LabAsk, taken: { look: Look; scene: Scene; at: Arrangement; more: readonly Box[] }, z: number, seen: Box, was?: Box | null, letters = 1): Box {
  const [m, size] = [mid(asked.room), { w: (SIGN.w * letters) / z, h: SIGN.h / z }];
  const home = { x: m.x - size.w / 2, y: m.y - size.h / 2, ...size };
  const shows = [home, ...asked.to].some((b) => meet(b, seen));
  const stands = (b: Box) => (!shows || inside(b, seen)) && !taken.more.some((o) => meet(o, b));
  if (was && Math.abs(was.w - size.w) < 0.01 && stands(was)) return was;
  if (stands(home)) return home;
  const { look, scene, at, more } = taken;
  const own = new Set(scene.areas.filter((a) => ask.touches.includes(a.id) || a.things.some((id) => ask.touches.includes(id))).map((a) => a.id));
  return freeFirst(standing(look, scene, at, own, z, more), home, size, shows ? seen : undefined, 5 / z);
}

/** Words of the screen's own size that belong to a place: `near` in the world, the rest in px of the screen. */
export interface Word {
  id: string;
  how: "new" | "moved" | "changed" | "out" | "clash" | "sum" | "part";
  words: string;
  /** Px it takes, when it is more than its words. */
  size?: Size;
  /** What it takes at least, when all of it has no room in the window. */
  least?: Size;
  near: Box;
}
export const WORD = { size: 13, line: 17, weight: 560, wide: 188, pad: { x: 9, y: 5 }, most: 4 };
export interface Put extends Word {
  /** Its place in the world at this zoom. */
  box: Box;
  /** It stands in its smallest size. */
  small?: boolean;
}

/** Each word on free ground of its own at this zoom, as near as there is room to what it says, and in the part of the
 *  window one sees when what it says is there too. `letters`: how much larger the person has them. `was`: where they stood; those that still stand well stay. What
 *  finds no room in the window is not put anywhere; `homeless` gets the sentences of these. */
export function wordsAt(words: readonly Word[], taken: { look: Look; scene: Scene; at: Arrangement; own: ReadonlySet<string>; more: readonly Box[] }, z: number, measure: Measure, seen?: Box, was: readonly Put[] = [], homeless: Word[] = [], letters = 1): Put[] {
  const { look, scene, at, own, more } = taken;
  const put: Put[] = [];
  const air = 5 / z;
  for (const w of words) {
    const ground = standing(look, scene, at, own, z, [...more, ...put.map((p) => p.box)]);
    const inner = WORD.wide - 2 * WORD.pad.x;
    const said = w.size ? w.words : cutTo(w.words, WORD.most, inner / WORD.size, WORD.weight, measure);
    const pieces = piecesOf(said, WORD.weight, measure);
    const lines = linesOf(pieces, inner / WORD.size);
    const wide = w.size?.w ?? (lines > 1 ? WORD.wide : Math.ceil(pieces.reduce((n, p) => n + p.width + p.space, 0) * WORD.size) + 2 * WORD.pad.x + 3);
    const px = letters / z;
    const size = { w: wide * px, h: (w.size?.h ?? lines * WORD.line + 2 * WORD.pad.y) * px };
    const sees = seen && (w.how === "sum" || meet(w.near, seen)) ? seen : undefined;
    if (w.size && !sees) continue;
    const stood = was.find((p) => p.id === w.id && p.how === w.how)?.box;
    const stays = stood && Math.abs(stood.w - size.w) < 1 && Math.abs(stood.h - size.h) < 1 && (!sees || inside(stood, sees)) && isFree(ground, grow(stood, air));
    if (w.size) {
      const least = { w: w.least!.w * px, h: w.least!.h * px };
      const full = stays ? stood : free(ground, w.near, size, { air, within: sees! });
      const box = full ?? free(ground, w.near, least, { air, within: sees! });
      if (box) put.push({ ...w, box, small: !full });
      continue;
    }
    const all = [...more, ...put.map((p) => p.box)];
    // a sentence has no ground of its own: where few names stand, it is not written over the branches
    const bare = !!look.calm && w.how === "sum";
    const box = stays ? stood : sees ? (free(ground, w.near, size, { air, within: sees }) ?? (bare ? null : free(covered(look, scene, at, z, all), w.near, size, { air: 2 / z, within: sees }))) : free(ground, w.near, size, { air });
    // what it says lies outside: there it stands whole, or the window's edge says it
    if (box && !sees && seen && meet(box, seen, 4 * air)) continue;
    // half a word at the edge says nothing: the sentence counts it, and its answer has the words
    if (!box) {
      if (w.how === "sum") homeless.push(w);
      continue;
    }
    put.push({ ...w, words: said, box });
  }
  return put;
}
const inside = (a: Box, b: Box): boolean => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
