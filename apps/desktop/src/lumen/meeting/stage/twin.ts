// The twin (ADR 0113): a portrait cut out of the person's own sentences, which looks at her from the side. While it
// reads them the rows come in from the right, one here and one there, and one line of light is drawn along the face.
// What it is evidence for lights up in the words themselves.
//
// It is as large as a head of her world and moves with the same camera, so it stands beside her in every window.

import type { Box, Light, Point, Twin, TwinGoals, TwinPiece } from "../types";
import { COLOURS, rgba, type TwinColours } from "./colours";
import { type Portrait, ROWS, Words } from "./portrait";
import { ASPECT, FRONT } from "./profile";
import { clamp, ease } from "./springs";

/** What it needs of the stage with every picture. */
export interface TwinPlace {
  /** Px of the page for one unit of her world, and where a point of it lies. */
  unit: number;
  css(x: number, y: number): Point;
  hx: number;
  /** Her words step in front of it. */
  words: Box | null;
  veil: number;
}

export interface DrawnTwin extends Twin {
  size(width: number, height: number, ratio: number): void;
  dress(light: Light): void;
  frame(dt: number, place: TwinPlace): void;
  readonly shows: number;
  dispose(): void;
}

const START: TwinGoals = { a: 0, x: 24.4, k: 0.95, read: 0, dim: 0 };
const SPEED: TwinGoals = { a: 4, x: 3, k: 3, read: 1.6, dim: 6 };
const KEYS = Object.keys(START) as (keyof TwinGoals)[];
const LIT_SPEED = 6;
/** Units of her world: how high the head is, and the height its crown is on. */
const HIGH = 25.4;
const CROWN = 14.4;
const EYES = 3.4;
/** Fainter than this it is not there. */
const GONE = 0.004;
/** Set again when it is needed this much larger or smaller. */
const STALE = 0.22;
/** Px a row comes from. */
const FROM = 90;

export function createTwin(canvas: HTMLCanvasElement, how: { calm: boolean; light: Light }): DrawnTwin {
  const x = canvas.getContext("2d");
  const now: TwinGoals = { ...START };
  const goals: TwinGoals = { ...START };
  const lit = new Map<string, { at: number; goal: number }>();
  const rows = new Float32Array(ROWS);
  const words = new Words();
  let colours: TwinColours = COLOURS[how.light].twin;
  let portrait: Portrait | null = null;
  let stale = true;
  let [W, H, ratio] = [1, 1, 1];
  let box: Box | null = null;
  let t = 0;

  /** The canvas is as large as the window only while something is on it. */
  function sheet(on: boolean): void {
    const [w, h] = on ? [Math.round(W * ratio), Math.round(H * ratio)] : [1, 1];
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  function move(dt: number): void {
    for (const k of KEYS) now[k] += (goals[k] - now[k]) * ease(SPEED[k], dt);
    for (const l of lit.values()) l.at += (l.goal - l.at) * ease(LIT_SPEED, dt);
    for (let r = 0; r < ROWS; r++) {
      const wanted = clamp(now.read * 1.5 - (((r * 7) % ROWS) / ROWS) * 0.5);
      rows[r]! += (wanted - rows[r]!) * (how.calm ? 1 : ease(5, dt));
    }
  }

  /** How much of a row is left where her words are in front of it. */
  function behind(y: number, high: number, { words: w, veil }: TwinPlace): number {
    if (!w || veil <= 0.02 || y + high <= w.top - 2) return 1;
    return 1 - 0.9 * veil * Math.min(1, (y + high - w.top + 2) / high);
  }

  function drawRow(c: CanvasRenderingContext2D, p: Portrait, r: number, b: Box, place: TwinPlace): void {
    const here = rows[r]!;
    if (here < 0.01) return;
    const high = (b.bottom - b.top) / ROWS;
    const y = b.top + r * high;
    const sway = how.calm ? 0 : (1 - here) ** 2 * FROM + Math.sin(t * 0.8 + r * 0.55) * 0.35;
    // the neck ends softly
    const foot = Math.min(1, 1 - Math.max(0, (r - ROWS * 0.8) / (ROWS * 0.2)));
    const share = now.a * here * foot * behind(y, high, place);
    const cut = (from: HTMLCanvasElement, alpha: number) => {
      if (alpha < 0.01) return;
      c.globalAlpha = share * alpha;
      const step = from.height / ROWS;
      c.drawImage(from, 0, r * step, from.width, step + 1, b.left + sway, y, b.right - b.left, high + 1 / ratio);
    };
    const dim = Math.max(0, now.dim);
    cut(p.all, 1 - 0.55 * dim);
    for (const [k, own] of p.habits) cut(own, (lit.get(k)?.at ?? 0) * dim);
  }

  /** One line of light along the face, as far as it has read. */
  function drawFace(c: CanvasRenderingContext2D, b: Box): void {
    const last = FRONT.length - 1;
    const high = b.bottom - b.top;
    const read = Math.floor(FRONT.length * Math.min(1, now.read * 1.15));
    c.lineWidth = 1.6;
    for (let i = 1; i < read; i++) {
      const v = i / last;
      const alpha = Math.min(1, v * 9) * clamp((0.93 - v) * 6);
      if (alpha <= 0.02) continue;
      c.beginPath();
      c.strokeStyle = rgba(colours.edge, now.a * alpha);
      c.moveTo(b.left + FRONT[i - 1]! * high - 1.5, b.top + ((i - 1) / last) * high);
      c.lineTo(b.left + FRONT[i]! * high - 1.5, b.top + v * high);
      c.stroke();
    }
  }

  return {
    words(lines: readonly (readonly TwinPiece[])[]) {
      const again = () => void (stale = true);
      words.take(lines, again);
      again();
    },
    to(asked) {
      Object.assign(goals, asked);
      // asked for less movement it stands where it belongs, and only fades
      if (how.calm) for (const k of ["x", "k", "read"] as const) now[k] = goals[k];
    },
    jump(asked) {
      Object.assign(goals, asked);
      Object.assign(now, asked);
      if (asked.read !== undefined) rows.fill(asked.read);
    },
    light(habits) {
      for (const l of lit.values()) l.goal = 0;
      for (const [k, goal] of Object.entries(habits)) {
        const l = lit.get(k);
        if (l) l.goal = goal;
        else lit.set(k, { at: 0, goal });
      }
    },
    at: (u, v) => (box ? [box.left + u * (box.right - box.left), box.top + v * (box.bottom - box.top)] : [W * 0.7, H * 0.3]),
    get box() {
      return box;
    },
    get shows() {
      return now.a;
    },

    size(width, height, to) {
      [W, H, ratio] = [width, height, to];
      stale = true;
    },
    dress(light) {
      colours = COLOURS[light].twin;
      stale = true;
    },

    frame(dt, place) {
      t += dt;
      move(dt);
      if (!x || now.a < GONE) {
        if (box) sheet(false);
        box = null;
        return;
      }
      const high = HIGH * place.unit * now.k;
      const [cx, top] = place.css(place.hx + now.x, CROWN * now.k + EYES * (1 - now.k));
      const y = top + (how.calm ? 0 : Math.sin(t * 1.3 + 1) * place.unit * 0.05);
      const left = cx - high * ASPECT * 0.52;
      box = { left, top: y, right: left + high * ASPECT, bottom: y + high };
      if (stale || !portrait || Math.abs(portrait.high - high) > high * STALE) {
        stale = false;
        portrait = words.set(high, ratio, colours);
      }
      sheet(true);
      x.setTransform(ratio, 0, 0, ratio, 0, 0);
      x.clearRect(0, 0, W, H);
      if (!portrait) return;
      for (let r = 0; r < ROWS; r++) drawRow(x, portrait, r, box, place);
      x.globalAlpha = 1;
      drawFace(x, box);
    },

    dispose() {
      portrait = null;
      box = null;
      sheet(false);
    },
  };
}
