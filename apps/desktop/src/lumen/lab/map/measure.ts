// How large a card is, before it is drawn: the words are measured, never laid out. A card keeps its size in the world at
// every distance, so nothing moves when somebody comes nearer. What it says follows from one rule: a name is there as
// soon as it can be read, inside its own card. So no name can ever lie over another, and the size of a card's name is
// the distance from which it speaks: the few decisions much stands on are set large and are read from far away.

import { linesOf, piecesOf, type Measure } from "../text";
import type { Size } from "../../canvas/types";
import type { Thing, Tier } from "./scene";

export interface Letters {
  size: number;
  line: number;
  weight: number;
}
export interface CardStyle {
  /** The width of a card, by how much rests on it. */
  width: Readonly<Record<Tier, number>>;
  name: Readonly<Record<Tier, Letters>>;
  text: Readonly<Record<Tier, Letters>>;
  pad: { x: number; y: number };
  /** Between the name and the text. */
  gap: number;
  /** What a card keeps free under its words: for its signs. */
  foot: number;
  /** The sizes a name may take when it stands alone, by how much rests on it, largest first. The last one always fits:
   *  a card is made high enough for it. It says from how far away the name can be read: 28 from 43 %, 56 from 21 %. */
  alone: Readonly<Record<Tier, readonly number[]>>;
}
/** The line of a name that stands alone, in its own size. */
export const ALONE_LINE = 1.16;
export interface Measured extends Size {
  lines: number;
  textLines: number;
  /** The size of its text. */
  text: number;
  /** The name alone. */
  alone: { size: number; lines: number };
}
export type Sizes = ReadonlyMap<string, Measured>;

export function measureCard(t: Thing, style: CardStyle, measure: Measure): Measured {
  const [name, text] = [style.name[t.tier], style.text[t.tier]];
  const w = style.width[t.tier];
  const inner = w - 2 * style.pad.x;
  const pieces = piecesOf(t.name, name.weight, measure);
  const lines = linesOf(pieces, inner / name.size);
  // a text that only says the name again is not said twice
  const says = t.text && t.text !== t.name ? t.text : "";
  const textLines = says ? linesOf(piecesOf(says, text.weight, measure), inner / text.size) : 0;
  const widest = Math.max(0, ...pieces.map((p) => p.width));
  const high = (size: number) => linesOf(pieces, inner / size) * size * ALONE_LINE + 1.4 * style.pad.y;
  const own = style.alone[t.tier];
  const least = own[own.length - 1]!;
  const h = Math.ceil(Math.max(2 * style.pad.y + lines * name.line + (textLines ? style.gap + textLines * text.line : 0) + style.foot, high(least)));
  const size = own.find((s) => widest * s <= inner && high(s) <= h) ?? least;
  const alone = { size, lines: linesOf(pieces, inner / size) };
  return { w, h, lines, textLines, text: text.size, alone };
}

export const measureAll = (things: Iterable<Thing>, style: CardStyle, measure: Measure): Sizes => new Map([...things].map((t) => [t.id, measureCard(t, style, measure)]));

/** Letters smaller than this on the screen cannot be read, in px. */
export const READABLE = 12;
/** The same for one who has larger letters: `letters` 1.3 is 130 %. At 100 % every card still says all of it. */
export const readable = (letters = 1): number => Math.min(15, READABLE * letters);
export type Says = "nothing" | "name" | "all";
/** What a card says at a zoom: all of it once its text can be read, before that its name alone. */
export const saysAt = (m: Measured, z: number, least = READABLE): Says => (m.text * z >= least - 0.05 ? "all" : m.alone.size * z >= least - 0.05 ? "name" : "nothing");
