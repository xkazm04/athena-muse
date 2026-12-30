// The row when there are more of them than fit with their names (ADR 0192): up to thirty, and two seats at the end that are
// nobody's. They still hang side by side in one window, small, and the one under the hand is looked at as through a
// lens, with her neighbours a little larger. Which one that is, is read off the row at rest and never off the seats as
// they stand just then: so none of them runs away from a hand, and every one is as far from the next as at rest. Where
// the row would become too small it is wider than its room and glides, as far as the hand has come across it.
//
// Eleven or fewer never come here: for them row.ts is the whole rule. Arithmetic in CSS pixels, like there.

import { lettersOf, type Place, restWidth, type Room, TALL, widthFor } from "./row";

/** So many always hang side by side, whatever room they have. */
const EVERYBODY = 11;
/** Px: in a narrower seat a name has no room, and is only shown for the one who is looked at. This and the two after
 *  LEAST are for a small window: they grow with its letters. */
const NAMED = 64;
/** Px: nobody gets smaller. A hand still finds her, and a picture this small is still somebody. */
const LEAST = 30;
/** Px: as large as she gets under the lens, and the smallest a seat with words in it can be. */
const LENS = 150;
const WORDS = 84;
/** How much of what the lens adds the first and the second neighbour take too. */
const BESIDE = [0.34, 0.1] as const;
/** The share of a seat that goes to the one under the lens at most, and what stays of it when neighbours take more. */
const GIVES = 0.2;
const KEEPS = 0.6;
/** Px between two seats, and the share of the room that is free at either end. */
const GAP = 2;
const SIDE = 0.03;

export interface Crowd {
  count: number;
  /** The one the hand, the keyboard or a word is on, or who is on her way; -1 is none. */
  near: number;
  /** Empty: she is on the stage. */
  away: number;
  /** So many at the end are not Athenas. They have words in them, as the empty seat has. */
  more: number;
}

/** Whether these rules hold: there are more than eleven, and side by side they would be too small for their names. */
export const isCrowd = (count: number, room: Room): boolean => count > EVERYBODY && restWidth(count, room) < NAMED * lettersOf(room);

const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);
const ofWords = ({ count, away, more }: Crowd) => (i: number): boolean => i === away || i >= count - more;

/** The widths while nobody is looked at. */
export function widthsAtRest(crowd: Crowd, room: Room): number[] {
  const all = Array.from({ length: crowd.count }, (_, i) => ofWords(crowd)(i));
  const words = all.filter(Boolean).length;
  const letters = lettersOf(room);
  const wide = WORDS * letters;
  const free = room.width * (1 - 2 * SIDE) - GAP * (crowd.count - 1) - wide * words;
  const each = Math.max(LEAST, Math.min(free / Math.max(1, crowd.count - words), NAMED * letters));
  return all.map((w) => (w ? wide : each));
}

/** The widths they go to. The row is as wide as at rest whoever is looked at, so its ends never move; and everybody
 *  gives the same to her, so she grows to both sides of the hand as the seats lie there. Only then do her neighbours
 *  take a little from the others on their own side. */
export function widthsInCrowd(crowd: Crowd, room: Room): number[] {
  const rest = widthsAtRest(crowd, room);
  const { near } = crowd;
  const fixed = ofWords(crowd);
  if (near < 0 || fixed(near)) return rest;
  const each = rest[near]!;
  const others = rest.map((_, i) => i).filter((i) => i !== near && !fixed(i));
  const grows = Math.max(0, Math.min(Math.min(LENS * lettersOf(room), widthFor(room)) - each, GIVES * each * others.length));
  const widths = rest.map((w, i) => (i === near ? each + grows : fixed(i) ? w : w - grows / others.length));
  for (const side of [others.filter((i) => i < near), others.filter((i) => i > near)]) {
    const takes = (i: number) => (BESIDE[Math.abs(i - near) - 1] ?? 0) * grows;
    const givers = side.filter((i) => !takes(i));
    const asked = sum(side.map(takes));
    if (!asked || !givers.length) continue;
    const share = Math.min(1, ((widths[givers[0]!]! - KEEPS * each) * givers.length) / asked);
    for (const i of side) widths[i]! += share * (takes(i) || -asked / givers.length);
  }
  return widths;
}

/** Px by which the row is wider than its room. */
export const beyond = (widths: readonly number[], room: Room): number => over(sum(widths) + GAP * (widths.length - 1) + 2 * SIDE * room.width - room.width);
/** Less than this cannot be seen, and is only how numbers are added up. */
const over = (px: number): number => (px > 0.01 ? px : 0);

/** Where they stand. `glide`: how far the row has gone along, 0 at its beginning and 1 at its end. */
export function placesInCrowd(widths: readonly number[], room: Room, glide: number, mirrored = false): Place[] {
  const more = beyond(widths, room);
  let at = more ? SIDE * room.width - glide * more : (room.width - sum(widths) - GAP * (widths.length - 1)) / 2;
  return widths.map((width) => {
    const middle = at + width / 2;
    at += width + GAP;
    return { x: mirrored ? room.width - middle : middle, width };
  });
}

export const gapInCrowd = GAP;

/** How far the row has glided for a hand that is `x` px along the room. */
export const glideOf = (x: number, room: Room, mirrored = false): number => {
  const share = (x - SIDE * room.width) / (room.width * (1 - 2 * SIDE));
  return Math.min(1, Math.max(0, mirrored ? 1 - share : share));
};

/** Whose seat lies under a hand `x` px along the room, once the row has glided there. */
export function seatUnder(x: number, crowd: Crowd, room: Room, mirrored = false): number {
  const places = placesInCrowd(widthsAtRest(crowd, room), room, glideOf(x, room, mirrored), mirrored);
  return places.findIndex((p) => Math.abs(p.x - x) <= (p.width + GAP) / 2);
}

/** How far the row has to glide so that seat `i` is where a hand would find it. */
export function glideTo(i: number, crowd: Crowd, room: Room): number {
  const widths = widthsAtRest(crowd, room);
  const more = beyond(widths, room);
  if (!more || i < 0) return 0;
  const [seat] = placesInCrowd(widths, room, 0).slice(i);
  // it stands at x = seat.x - glide * more, and a hand there has glided the row by glideOf(x)
  return glideOf((seat!.x + (more * SIDE) / (1 - 2 * SIDE)) / (1 + more / (room.width * (1 - 2 * SIDE))), room);
}

/** Px from the line down to where a hand still means a seat that is `width` wide. */
export const reachOf = (width: number, room: Room): number => width * TALL + 26 * lettersOf(room);
