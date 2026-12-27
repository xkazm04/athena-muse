// The letters that hang on the line (ADR 0113). Every crossbar is the line itself: it opens where a letter
// stands and stays where the letter needs a bar. A letter is one unit high, from -0.5 to 0.5 around the line,
// and made of strokes only, so it can unfold out of the line and fold back into it. Accents sit above. A
// character that is not drawn here is set in the app's own face, on the same line.

import { FACE, whenFaceComes } from "./faces";

interface Letter {
  width: number;
  /** An SVG path; empty when the letter is nothing but its bar. */
  path: string;
  /** From where to where the line stays as its crossbar. */
  bar?: readonly [from: number, to: number];
}

const O = "M-.43 0C-.43 -.30 -.25 -.5 0 -.5S.43 -.30 .43 0S.25 .5 0 .5S-.43 .30 -.43 0Z";
const D = "M-.31 -.5V.5H-.03C.22 .5 .37 .31 .37 0S.22 -.5 -.03 -.5Z";

const LETTERS: Readonly<Record<string, Letter>> = {
  A: { width: 0.8, path: "M-.40 .5L0 -.5L.40 .5", bar: [-0.2, 0.2] },
  B: {
    width: 0.62,
    path: "M-.27 -.5V.5H.05C.22 .5 .33 .41 .33 .25S.22 0 .05 0M-.27 -.5H.02C.18 -.5 .27 -.41 .27 -.25S.18 0 .02 0",
    bar: [-0.27, 0.05],
  },
  C: { width: 0.76, path: "M.36 -.30C.28 -.43 .15 -.5 0 -.5C-.25 -.5 -.41 -.30 -.41 0S-.25 .5 0 .5C.15 .5 .28 .43 .36 .30" },
  D: { width: 0.72, path: D },
  E: { width: 0.58, path: "M.28 -.5H-.26V.5H.28", bar: [-0.26, 0.2] },
  F: { width: 0.55, path: "M.28 -.5H-.24V.5", bar: [-0.24, 0.18] },
  G: { width: 0.8, path: "M.37 -.31C.29 -.43 .16 -.5 0 -.5C-.25 -.5 -.41 -.30 -.41 0S-.25 .5 0 .5C.24 .5 .39 .33 .39 0", bar: [0.08, 0.39] },
  H: { width: 0.68, path: "M-.33 -.5V.5M.33 -.5V.5", bar: [-0.33, 0.33] },
  I: { width: 0.1, path: "M0 -.5V.5" },
  J: { width: 0.46, path: "M.16 -.5V.22C.16 .41 .06 .5 -.08 .5C-.19 .5 -.26 .44 -.29 .35" },
  K: { width: 0.64, path: "M-.28 -.5V.5M.32 -.5L-.28 .08M-.08 -.12L.34 .5" },
  L: { width: 0.52, path: "M-.24 -.5V.5H.28" },
  M: { width: 0.84, path: "M-.40 .5V-.5L0 .18L.40 -.5V.5" },
  N: { width: 0.72, path: "M-.34 .5V-.5L.34 .5V-.5" },
  O: { width: 0.86, path: O },
  P: { width: 0.58, path: "M-.26 .5V-.5H.04C.21 -.5 .31 -.41 .31 -.25S.21 0 .04 0", bar: [-0.26, 0.04] },
  Q: { width: 0.86, path: `${O}M.10 .20L.42 .56` },
  R: { width: 0.62, path: "M-.27 .5V-.5H.04C.21 -.5 .31 -.41 .31 -.25S.21 0 .04 0M.04 0L.33 .5", bar: [-0.27, 0.04] },
  S: {
    width: 0.6,
    path: "M.27 -.32C.22 -.44 .12 -.5 0 -.5C-.16 -.5 -.27 -.41 -.27 -.27C-.27 -.10 -.13 -.05 .01 0C.17 .05 .30 .10 .30 .27C.30 .41 .18 .5 .01 .5C-.14 .5 -.26 .43 -.31 .29",
  },
  T: { width: 0.68, path: "M-.33 -.5H.33M0 -.5V.5" },
  U: { width: 0.68, path: "M-.33 -.5V.14C-.33 .36 -.21 .5 0 .5S.33 .36 .33 .14V-.5" },
  V: { width: 0.76, path: "M-.38 -.5L0 .5L.38 -.5" },
  W: { width: 1.08, path: "M-.53 -.5L-.27 .5L0 -.42L.27 .5L.53 -.5" },
  X: { width: 0.7, path: "M-.33 -.5L.35 .5M.33 -.5L-.35 .5" },
  Y: { width: 0.7, path: "M-.35 -.5L0 .02L.35 -.5M0 .02V.5" },
  Z: { width: 0.64, path: "M-.30 -.5H.30L-.31 .5H.32" },
  Θ: { width: 0.86, path: O, bar: [-0.43, 0.43] },
  Ł: { width: 0.52, path: "M-.24 -.5V.5H.28M-.40 .10L.02 -.18" },
  Ø: { width: 0.86, path: `${O}M-.36 .52L.36 -.52` },
  Đ: { width: 0.72, path: D, bar: [-0.44, 0] },
  "-": { width: 0.4, path: "", bar: [-0.16, 0.16] },
  "'": { width: 0.12, path: "M0 -.5V-.34" },
  ".": { width: 0.12, path: "M0 .47V.5" },
  "&": {
    width: 0.72,
    path: "M.34 .5L-.16 -.18C-.26 -.33 -.18 -.5 -.02 -.5S.20 -.33 .06 -.20L-.20 0C-.42 .20 -.30 .5 -.06 .5C.16 .5 .28 .30 .32 .10",
  },
};

/** Accents, by the combining mark a letter falls apart into. */
const MARKS: Readonly<Record<string, string>> = {
  "\u0301": "M-.05 -.62L.08 -.76", // acute
  "\u0300": "M.05 -.62L-.08 -.76", // grave
  "\u030c": "M-.11 -.76L0 -.63L.11 -.76", // caron
  "\u0302": "M-.11 -.63L0 -.76L.11 -.63", // circumflex
  "\u0308": "M-.12 -.69h.01M.11 -.69h.01", // two dots
  "\u030a": "M-.075 -.70a.075 .075 0 1 0 .15 0a.075 .075 0 1 0 -.15 0", // ring
  "\u0303": "M-.13 -.66C-.07 -.76 -.03 -.72 0 -.69S.08 -.62 .13 -.72", // tilde
  "\u0304": "M-.12 -.68H.12", // macron
  "\u0306": "M-.11 -.75C-.07 -.62 .07 -.62 .11 -.75", // breve
  "\u0307": "M0 -.69h.01", // one dot
  "\u0327": "M0 .5C.09 .57 .06 .67 -.07 .67", // cedilla
  "\u0328": "M.16 .5C.05 .56 .05 .67 .18 .67", // ogonek
  "\u030b": "M-.10 -.62L-.02 -.76M.06 -.62L.14 -.76", // double acute
};

export interface Glyph {
  /** The letter, or a whole name in a script whose letters hold on to each other. */
  c: string;
  marks: readonly string[];
}

/** The air between two letters, and the width of a space, in letter heights. */
export const AIR = 0.24;
const SPACE = 0.42;
/** A character without a drawing here: about as wide as this, until it can be measured. */
const FOREIGN = 0.66;

/** Scripts whose letters join, or run from right to left: cut into letters, a name in them could not be read.
 *  So it stays whole, and the browser sets it. */
const JOINED = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Thai}]/u;
const FROM_THE_RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}]/u;
const COMBINING = /\p{M}/u;

/** A name that is written from right to left grows towards the left. */
export const fromTheRight = (text: string): boolean => FROM_THE_RIGHT.test(text);

/** The letters of a text as they hang on the line: capitals, each with its accents apart. */
export function glyphs(text: string): Glyph[] {
  const clean = text.normalize("NFC");
  if (JOINED.test(clean)) return [{ c: clean.trim(), marks: [] }];
  const out: Glyph[] = [];
  for (const one of clean) {
    const parts = [...one.toUpperCase().normalize("NFD")];
    const marks = parts.filter((p) => MARKS[p]);
    // an accent nobody drew here goes; its letter stays
    parts.filter((p) => !COMBINING.test(p)).forEach((c, i) => out.push({ c, marks: i ? [] : marks }));
  }
  return out;
}

export const sameGlyph = (a: Glyph, b: Glyph): boolean => a.c === b.c && a.marks.join() === b.marks.join();

/** What is not drawn above is set at this size and scaled down: a canvas does not set type smaller than a pixel. */
const SET = 140;
const foreignFont = `100 ${SET}px ${FACE}`;

let measure: CanvasRenderingContext2D | null | undefined;
function foreignWidth(c: string): number {
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return FOREIGN * [...c].length;
  measure.font = foreignFont;
  return Math.max(0.1, measure.measureText(c).width / 100);
}

/** Tells when the face of the letters that are not drawn here has come: they are as wide as it says. */
export function whenLettersCome(word: readonly Glyph[], again: () => void): void {
  whenFaceComes(foreignFont, word.map((g) => (LETTERS[g.c] ? "" : g.c)).join(""), again);
}

export function widthOf(c: string): number {
  if (c === " ") return SPACE;
  return LETTERS[c]?.width ?? foreignWidth(c);
}

export const barOf = (c: string): readonly [number, number] | undefined => LETTERS[c]?.bar;

/** How far a letter reaches over the line and under it: accents, tails and faces of others need more room. */
export function reachOf(g: Glyph): { up: number; down: number } {
  if (!LETTERS[g.c]) return { up: 0.95, down: 0.95 };
  return { up: g.marks.length ? 0.82 : 0.56, down: g.c === "Q" || g.marks.length ? 0.7 : 0.56 };
}

const paths = new Map<string, Path2D>();
function pathOf(d: string): Path2D {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
}

/** One letter at the origin, one unit high. The caller has set the place, the size and the stroke. */
export function drawGlyph(x: CanvasRenderingContext2D, g: Glyph): void {
  const letter = LETTERS[g.c];
  if (letter?.path) x.stroke(pathOf(letter.path));
  else if (!letter && g.c !== " ") {
    x.save();
    x.fillStyle = x.strokeStyle;
    x.textAlign = "center";
    x.textBaseline = "alphabetic";
    x.scale(0.01, 0.01);
    x.font = foreignFont;
    x.fillText(g.c, 0, 50);
    x.restore();
  }
  for (const m of g.marks) x.stroke(pathOf(MARKS[m]!));
}

/** What is not written yet is drawn in dashes: so much of it, and so much air, in letter heights. */
const DASHES = [0.05, 0.056];

/** The same letter before it is written, with its bar, for which the line made room. */
export function drawFaint(x: CanvasRenderingContext2D, g: Glyph): void {
  const letter = LETTERS[g.c];
  x.setLineDash(DASHES);
  if (letter?.path) x.stroke(pathOf(letter.path));
  if (letter?.bar) {
    x.beginPath();
    x.moveTo(letter.bar[0], 0);
    x.lineTo(letter.bar[1], 0);
    x.stroke();
  }
  if (!letter && g.c !== " ") {
    x.save();
    x.textAlign = "center";
    x.textBaseline = "alphabetic";
    x.scale(0.01, 0.01);
    x.lineWidth *= 100;
    x.setLineDash(DASHES.map((v) => v * 100));
    x.font = foreignFont;
    x.strokeText(g.c, 0, 50);
    x.restore();
  }
  for (const m of g.marks) x.stroke(pathOf(MARKS[m]!));
  x.setLineDash([]);
}

/** The strokes of a letter, for whoever draws it elsewhere (a relief, a test). */
export const strokesOf = (g: Glyph): string[] => [LETTERS[g.c]?.path ?? "", ...g.marks.map((m) => MARKS[m]!)].filter(Boolean);
