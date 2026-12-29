// Where the seats of the row stand, and who makes room when one of them grows (ADR 0109). Arithmetic in
// CSS pixels and nothing else, so it can be tried without a window. The rules it keeps: the row never leaves
// the window, its ends hardly move when a hand comes near, and a hand that stands still never makes two seats
// take turns. More than eleven can be too many for it: then crowd.ts says where they stand.

import films from "../films.json";

/** What there is for the row: the window's width, and the height between the line and whatever stands under it. */
export interface Room {
  width: number;
  height: number;
}

export interface Place {
  /** Its middle, from the start of the row's box. */
  x: number;
  width: number;
}

/** A picture is drawn this much wider than its seat, so that soft sides lie over one another. */
export const OVER = 1.32;
/** The height of a picture for a seat of width 1. */
export const TALL = (OVER * films.height) / films.width;
/** A name stands this far down her picture, where she has faded out. */
const NAME_AT = 0.92;
/** Px: a line of text, and room for it to grow under the hand. A name of two lines stands on her faded foot. */
const NAME = 26;
/** Names grow with the window, as every other word of the meeting does (talk/places.ts). */
const LETTERS_FROM = 1400;
const LETTERS_MOST = 1.7;

/** Px that stay free at either end of the row, whatever grows. */
const EDGE = 16;
/** The share of the window that is free at either end while nothing grows. */
const SIDE = 0.03;
/** Between two seats, in widths of a seat. */
const GAP = 0.055;
/** Px: a seat never gets wider than this, or she would be larger than her film. */
const WIDEST = 208;
const NEAR_WIDEST = 320;

/** How much the one under the hand grows, its neighbours, and one who was called while no hand is near. */
const NEAR = 1.9;
const BESIDE = 1.08;
const CALLED = 1.14;
/** In a low room everybody is smaller, so that the one under the hand can still grow by this much. */
const NEAR_LEAST = 1.4;
/** The others give this much of their width at most, and the ends of the row move this many px at most. */
const GIVES = 0.86;
const STEP = 12;

/** How much larger the names are than in a small window. */
export const lettersOf = (room: Room): number => Math.min(LETTERS_MOST, Math.max(1, room.width / LETTERS_FROM));

/** Px from the line to the foot of a name, for a seat of this width. */
export const heightOf = (width: number, letters: number): number => width * TALL * NAME_AT + NAME * letters;
/** How wide a seat is that takes the whole height. */
export const widthFor = (room: Room): number => (room.height - NAME * lettersOf(room)) / (TALL * NAME_AT);

/** How wide every seat is while no hand is near. */
export function restWidth(count: number, room: Room): number {
  const across = (room.width * (1 - 2 * SIDE)) / (count + (count - 1) * GAP);
  return Math.max(24, Math.min(across, widthFor(room) / NEAR_LEAST, WIDEST));
}

/** The height for a row whose room has none of its own, as in Settings: the seats go across the whole width, and the one
 *  under the hand can grow by the least. A CSS length for a box in the container that is as wide as the row. */
export function fitting(count: number): string {
  const across = (100 * (1 - 2 * SIDE)) / (count + (count - 1) * GAP);
  return `calc(${(across * NEAR_LEAST * TALL * NAME_AT).toFixed(3)}cqi + ${NAME}px)`;
}

/** How wide the one under the hand gets: as much as there is room for, up to 1.9 times. */
export function nearWidth(rest: number, room: Room): number {
  return Math.max(rest, Math.min(rest * NEAR, widthFor(room), NEAR_WIDEST));
}

/** Px between two seats. It does not change when one of them grows. */
export const gapOf = (count: number, room: Room): number => restWidth(count, room) * GAP;

const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);

/** Which seats are special; -1 is none. */
export interface Special {
  /** Under the hand. */
  near: number;
  /** She was called, and is on her way to the stage. */
  called: number;
  /** Empty: she is on the stage. */
  away: number;
}

/** The width every seat goes to. */
export function widthsFor(count: number, room: Room, { near, called, away }: Special): number[] {
  const rest = restWidth(count, room);
  // in an empty seat there is nobody to look at closely
  if (near < 0 || near === away) return Array.from({ length: count }, (_, i) => (i === called ? rest * CALLED : rest));

  const large = nearWidth(rest, room);
  const shares = Array.from({ length: count }, (_, i) => (i === near ? 0 : Math.abs(i - near) === 1 ? BESIDE : 1));
  const asked = sum(shares) * rest;
  if (!asked) return [large];
  // the others make room, so that the ends of the row stay where they are, or nearly
  const kept = rest * count + 2 * STEP - large;
  const most = room.width - 2 * EDGE - gapOf(count, room) * (count - 1) - large;
  const share = Math.min(Math.max(GIVES, Math.min(1, kept / asked)), most / asked);
  return shares.map((s, i) => (i === near ? large : s * rest * share));
}

/** Where they stand, side by side in the middle of the room. `mirrored`: from right to left. */
export function placesOf(widths: readonly number[], room: Room, mirrored = false): Place[] {
  const gap = gapOf(widths.length, room);
  let at = (room.width - sum(widths) - gap * (widths.length - 1)) / 2;
  return widths.map((width) => {
    const middle = at + width / 2;
    at += width + gap;
    return { x: mirrored ? room.width - middle : middle, width };
  });
}
