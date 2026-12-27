// A wish that has no picture of its own (ADR 0113): the one word in it that matters stands up out of the lines.
// Small words and the verb in front step aside. Under it runs a line that is the person's, and waits for a date.

import { FACE, whenFaceComes } from "./faces";
import { ASPECT, COLUMNS, type DrawPoint, ROWS } from "./reliefs";
import { smooth } from "./springs";

const list = (...words: string[]) => new Set(words.join(" ").split(" "));
/** After one of these stands a thing, never what is to be done. */
const THE = list("a an the my our your his her their this that these those some any all own");
/** Words that never are what a wish is about: small ones, and those that only say when, how, or how much. */
const SMALL = list(
  [...THE].join(" "),
  "and or but of to in on at for from with by about into over under after before until while when so than as if what how which who where why",
  "i we you he she it they me us him them myself ourselves i'm i'd i've i'll we're we'd it's that's let's one ones",
  "is are was were be been being do does did done don't doesn't didn't can't won't have has had will would can could should must know",
  "want wants need needs like help please get getting make making go going take taking find finding keep start try",
  "everything anything something nothing everyone everybody anyone someone somebody nobody thing things stuff lot lots bit part rid rest",
  "new old next last first more most less much many few enough really just very finally out up off down away together again soon now",
  "often better faster properly quickly ready right maybe also too once always never already other another",
  "every each time hour hours minute minutes day days week weeks weekend month months year years today tonight tomorrow morning evening night spring summer autumn fall winter end",
  "january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday",
  "أريد اريد أود اود أن ان إلى الى في من على عن مع قبل بعد حتى كل شيء هذا هذه لي",
);
/** What comes after one of these is about when, where, or for whom, not about what. */
const TURNS = list("before after for with by until because so when while without in قبل بعد حتى مع في");
const PAIR = 14;
const LONGEST = 16;

/** The word of a wish that stands for it: "Plan my mother's birthday before June" gives "Birthday". */
export function keyWord(wish: string): string {
  const words = wish
    .replace(/[^\p{L}\p{N}'’ -]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "";
  const low = words.map((w) => w.toLowerCase().replace(/’/g, "'"));
  const all = words.map((_, i) => i);
  const own = all.filter((i) => !SMALL.has(low[i]!));
  /** What stands before that word, without the first one: it is what is to be done, unless it is a thing already. */
  const things = (to: number) => {
    const here = own.filter((i) => i < to);
    return low.slice(0, here[0]).some((w) => THE.has(w)) ? here : here.slice(1);
  };
  const turn = low.findIndex((w, i) => TURNS.has(w) && things(i).length > 0);
  const left = [things(turn < 0 ? words.length : turn), own, all].find((x) => x.length)!;
  const last = left[left.length - 1]!;
  let key = words[last]!;
  if (left[left.length - 2] === last - 1 && `${words[last - 1]} ${key}`.length <= PAIR) key = `${words[last - 1]} ${key}`;
  if (key.length > LONGEST) key = `${key.slice(0, LONGEST - 1)}…`;
  return key.charAt(0).toUpperCase() + key.slice(1);
}

const WEIGHT = 760;
const LINE_HEIGHT = 1.1;
/** The line under the word: its half height, and how high it stands. */
const UNDER = 0.032;

/** Tells when the face of a word has come, if it was not there yet. */
export const whenWordComes = (word: string, again: () => void): void => whenFaceComes(`${WEIGHT} 100px ${FACE}`, word, again);

interface Setting {
  rows: string[];
  px: number;
}

/** In as many rows as make it largest. One row wins unless two are clearly larger. */
function setIn(x: CanvasRenderingContext2D, text: string): Setting {
  const words = text.split(/\s+/);
  let best: Setting | null = null;
  x.font = `${WEIGHT} 100px ${FACE}`;
  for (let n = 1; n <= Math.min(3, words.length); n++) {
    const rows = broken(words, n, (text.length / n) * 1.12);
    const width = Math.max(...rows.map((r) => x.measureText(r).width), 1);
    const px = Math.min(210, (100 * COLUMNS * 0.84) / width, (ROWS * 0.62) / rows.length / 1.08);
    if (!best || px > best.px * 1.05) best = { rows, px };
  }
  return best ?? { rows: [text], px: 100 };
}
function broken(words: readonly string[], count: number, most: number): string[] {
  const rows: string[] = [];
  const left = [...words];
  for (let k = 0; k < count && left.length; k++) {
    let row = left.shift()!;
    while (left.length && (k === count - 1 || `${row} ${left[0]}`.length <= most)) row = `${row} ${left.shift()}`;
    rows.push(row);
  }
  return rows;
}

/** How a word stands up out of the lines. An empty one is only the line under it. */
export function drawWord(word: string): DrawPoint {
  const canvas = document.createElement("canvas");
  canvas.width = COLUMNS;
  canvas.height = ROWS;
  const x = canvas.getContext("2d", { willReadFrequently: true });
  const { rows, px } = x && word ? setIn(x, word) : { rows: [], px: 100 };
  const line = px * LINE_HEIGHT;
  const top = ROWS * 0.47 - ((rows.length - 1) * line) / 2;
  const letters = new Float32Array(COLUMNS * ROWS);
  let widest = COLUMNS * 0.5;
  if (x && rows.length) {
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `${WEIGHT} ${px}px ${FACE}`;
    rows.forEach((r, i) => x.fillText(r, COLUMNS / 2, top + i * line));
    widest = Math.max(...rows.map((r) => x.measureText(r).width));
    const seen = x.getImageData(0, 0, COLUMNS, ROWS).data;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) letters[(ROWS - 1 - j) * COLUMNS + i] = seen[(j * COLUMNS + i) * 4 + 3]! / 255;
  }
  const round = Math.max(2, Math.round(px * 0.035));
  const body = blurred(blurred(letters, round), round);
  const edge = blurred(letters, 1);
  const base = 1 - ((top + (rows.length - 0.5) * line + ROWS * 0.075) / ROWS) * 2;
  const half = Math.min(ASPECT * 0.82, (widest / COLUMNS) * ASPECT);
  return (px_, y, out, column, row) => {
    const i = row * COLUMNS + column;
    if (body[i]! > 0.01) {
      out[0] = Math.sqrt(body[i]!) * 0.115 * Math.min(1, px / 90);
      out[1] = smooth(0.25, 0.75, edge[i]!);
      out[2] = 1.75;
    }
    const q = Math.hypot(Math.max(0, Math.abs(px_) - half), y - base) / UNDER;
    if (q >= 1) return;
    out[0] = Math.sqrt(1 - q * q) * UNDER;
    out[1] = 1 - smooth(0.8, 1, q);
    out[2] = 1.2;
    out[3] = 1;
  };
}

/** The mean of everything within `r` points, along the rows and then along the columns. */
function blurred(from: Float32Array, r: number): Float32Array {
  const across = new Float32Array(from.length);
  const out = new Float32Array(from.length);
  mean(from, across, r, COLUMNS, 1, ROWS, COLUMNS);
  mean(across, out, r, ROWS, COLUMNS, COLUMNS, 1);
  return out;
}
function mean(from: Float32Array, to: Float32Array, r: number, length: number, step: number, lines: number, next: number): void {
  const at = (i: number) => Math.max(0, Math.min(length - 1, i)) * step;
  for (let l = 0; l < lines; l++) {
    const start = l * next;
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += from[start + at(i)]!;
    for (let i = 0; i < length; i++) {
      to[start + i * step] = sum / (2 * r + 1);
      sum += from[start + at(i + r + 1)]! - from[start + at(i - r)]!;
    }
  }
}
