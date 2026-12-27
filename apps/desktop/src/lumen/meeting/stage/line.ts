// The line of the first meeting (ADR 0113): a string with real tension. It answers a touch, carries her
// voice and yours, letters rise out of it, and it is where you sign. This file puts its parts together and
// draws them; how the string moves is in string.ts, the voices in waves.ts, letters in word.ts, your hand in
// ink.ts. A line at rest is not drawn again. Asked for less movement, it shows every state and stands still.

import type { Box, EarsNow, Light, Line, LineGoals, Stroke, VoiceNow, WordHow } from "../types";
import { Clock } from "./clock";
import { between, COLOURS, type LineColours, rgba, type Rgb255 } from "./colours";
import { Ink } from "./ink";
import { clamp, move, put, spring } from "./springs";
import { POINTS, TautString } from "./string";
import { Waves } from "./waves";
import { type Span, strokeOf, Word } from "./word";

/** The line as the scene drives it. */
export interface DrawnLine extends Line {
  size(width: number, height: number, dpr: number): void;
  light(light: Light): void;
  /** Without the light around its strokes: the dearest part of it, for a slow machine. */
  plain: boolean;
  /** The height it is on its way to. The rows of the ground lie down around it. */
  readonly goal: number;
  frame(dt: number, voice: VoiceNow | null, ears: EarsNow): void;
  dispose(): void;
}

export interface LineHow {
  calm: boolean;
  light: Light;
}

const START: LineGoals = { a: 1, glow: 1, her: 0, you: 0, think: 0, warm: 0, dimMid: 0, span: 1, sign: 0, mark: 0, mw: 60, mh: 6, cx: 0.5, cw: 0.2, up: 0 };
/** How fast a goal is approached when nobody asks for another speed. */
const SPEED = 6;
const HEIGHT_SPEED = 5.2;
/** Her voice reaches this share of the window's height. */
const REACH = 0.062;
/** What is left of the line's light where a letter stands in it. */
const UNDER_LETTER = 0.2;
/** Pictures in a row with nothing new before it stops drawing. */
const STILL = 3;
/** ATHENA: how long T and H take to meet, and how long Θ takes to stand. */
const MEET_MS = 430;
const STAND_MS = 520;

interface Run {
  /** 0 to 1 over its way. */
  at: number;
  seconds: number;
  colour: "hot" | "warm";
  from: number;
  to: number;
}

export function createLine(canvas: HTMLCanvasElement, how: LineHow): DrawnLine {
  const x = canvas.getContext("2d");
  const { calm } = how;
  const now: LineGoals = { ...START };
  const goals: LineGoals = { ...START };
  const speeds = Object.fromEntries(Object.keys(START).map((k) => [k, SPEED])) as Record<keyof LineGoals, number>;
  const keys = Object.keys(START) as (keyof LineGoals)[];
  const height = spring(0, HEIGHT_SPEED);
  const string = new TautString((share, strength) => line.onpluck?.(share, strength));
  const waves = new Waves();
  const word = new Word(calm);
  const ink = new Ink();
  const clock = new Clock();
  let colours: LineColours = COLOURS[how.light].line;
  let [W, H, dpr] = [1, 1, 1];
  let placed = false;
  let runs: Run[] = [];
  let approved = 0;
  let still = 0;
  let t = 0;

  const wake = () => {
    still = 0;
  };

  const line: DrawnLine = {
    onpluck: null,
    plain: false,

    to(asked, speed = SPEED) {
      for (const k of keys) {
        const g = asked[k];
        if (g === undefined) continue;
        goals[k] = g;
        speeds[k] = speed;
      }
    },
    jump(asked) {
      for (const k of keys) {
        const g = asked[k];
        if (g !== undefined) now[k] = goals[k] = g;
      }
      wake();
    },
    now: (key) => now[key],

    goto(y, at = false) {
      height.goal = y;
      if (at || calm || !placed) put(height, y);
      placed = true;
      wake();
    },
    get y() {
      return height.at;
    },
    get goal() {
      return height.goal;
    },

    hit(at, strength, width) {
      if (!calm) string.hit(at, strength, width);
    },
    run(colour = "hot", seconds = 1.1, from = -0.12, to = 1.12) {
      runs.push({ at: 0, seconds, colour, from, to });
    },
    bump: (id, at, width, h) => string.bump(id, at, width, h),
    flat: () => string.flat(),
    pointer(at, y, down) {
      if (!calm) string.pointer(at, y - height.at, down);
    },
    leave: () => string.leave(),

    penDown: (at, y) => ink.down(at, y - height.at),
    penMove: (at, y) => ink.to(at, y - height.at),
    penUp: () => ink.up(),
    get writing() {
      return ink.writing;
    },
    ink: (): readonly Stroke[] => ink.strokes,
    clearInk() {
      ink.clear();
      wake();
    },
    inkTo: (other, colour) => ink.into(other, colour),
    approve(share) {
      approved = share;
      wake();
    },

    word(text, how_: WordHow = {}) {
      word.set(text, how_, W);
      wake();
    },
    spell(letters) {
      word.spell(letters);
      wake();
    },
    spelled: (): Box | null => word.box(height.at),
    async theta() {
      const h = word.height;
      if (word.close() && !calm) await clock.after(MEET_MS);
      wake();
      word.set("Θ", { h, col: "hot" }, W);
      if (!calm) await clock.after(STAND_MS);
      return { height: word.height, stroke: strokeOf(word.height) };
    },
    drop() {
      word.drop();
      wake();
    },

    size(width, h, ratio) {
      if (placed) {
        // another window: it keeps its share of the height, and what is written on it stays in the middle
        put(height, Math.round((height.goal / H) * h - 0.5) + 0.5);
        ink.shift((width - W) / 2);
      }
      [W, H, dpr] = [width, h, ratio];
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(h * ratio);
      string.size(width, h);
      word.resize(width);
      wake();
    },
    light(light) {
      colours = COLOURS[light].line;
      wake();
    },
    frame,
    dispose() {
      clock.finish();
      canvas.width = canvas.height = 1;
    },
  };

  function frame(real: number, voice: VoiceNow | null, ears: EarsNow): void {
    const dt = Math.min(real, 0.05);
    t += dt;
    clock.move(dt);
    for (const k of keys) now[k] += (goals[k] - now[k]) * Math.min(1, dt * speeds[k]);
    move(height, dt);
    string.move(dt);
    waves.move(dt, voice?.wave ?? null, ears, now);
    word.move(dt);
    ink.move(dt);
    for (const r of runs) r.at += dt / r.seconds;
    runs = runs.filter((r) => r.at < 1);
    still = resting() ? still + 1 : 0;
    if (still <= STILL) draw();
  }

  function resting(): boolean {
    if (runs.length || ink.writing || now.think >= 0.01) return false;
    if (Math.abs(height.goal - height.at) >= 0.02 || Math.abs(height.v) >= 0.05) return false;
    return keys.every((k) => Math.abs(goals[k] - now[k]) < 0.002) && word.resting && string.resting && waves.resting;
  }

  /** Where the line is, in px from the top of the window, under one of its points or anywhere between two. */
  const at = (i: number) => height.at + string.at(i);
  const yAt = (px: number) => {
    const k = clamp(string.indexAt(px), 0, POINTS - 1.001);
    const a = Math.floor(k);
    return at(a) + (at(a + 1) - at(a)) * (k - a);
  };

  function draw(): void {
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    if (now.a >= 0.004) drawLine(x);
    if (now.sign >= 0.01 && ink.strokes.length) {
      x.save();
      x.lineCap = "round";
      x.strokeStyle = rgba(colours.warm, now.sign);
      shine(x, colours.warm, 0.7 * now.sign, 12);
      ink.draw(x, height.at);
      x.restore();
    }
  }

  function drawLine(c: CanvasRenderingContext2D): void {
    const { open, bars } = word.empty ? { open: [], bars: [] } : word.gaps();
    const light = lightAlong(c, now, W, open, word.height * 0.16);
    const base = between(colours.cool, colours.warm, now.warm);
    const hot = between(colours.hot, colours.warm, now.warm * 0.8);
    c.lineCap = "round";
    c.lineJoin = "round";
    curve(c, at, 5, light(base, 0.1 * now.a * now.glow));
    curve(c, at, 1.5, light(hot, 0.92 * now.a), base, 0.75 * now.a);
    drawVoices(c, light, base, hot);
    for (const r of runs) drawRun(c, r);
    if (now.mark > 0.01) drawMark(c);
    if (approved > 0.002) drawApproval(c);
    if (now.think > 0.01) drawThought(c, base, hot);
    if (word.empty && !word.caret) return;
    const letter = word.colour === "warm" ? colours.warm : colours.hot;
    const glow = colours.ink || line.plain ? null : word.colour === "warm" ? colours.warm : colours.cool;
    word.draw(c, { letter, glow, yours: colours.warm, dpr, line: yAt }, bars, height.at);
  }

  /** The light around whatever is stroked next. Paper has none. */
  function shine(c: CanvasRenderingContext2D, colour: Rgb255, alpha: number, blur: number): void {
    if (colours.ink || line.plain) return;
    c.shadowColor = rgba(colour, alpha);
    c.shadowBlur = blur * dpr;
  }

  /** One stroke along all points of the string, bent by `f`. */
  function curve(c: CanvasRenderingContext2D, f: (i: number) => number, width: number, stroke: CanvasGradient | string, glow?: Rgb255, alpha = 1): void {
    c.beginPath();
    let [px, py] = [0, f(0)];
    c.moveTo(px, py);
    for (let i = 1; i < POINTS; i++) {
      const [qx, qy] = [string.xOf(i), f(i)];
      c.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2);
      [px, py] = [qx, qy];
    }
    c.lineTo(px, py);
    c.lineWidth = width;
    c.strokeStyle = stroke;
    if (glow) shine(c, glow, alpha, 18);
    c.stroke();
    c.shadowBlur = 0;
  }

  function drawVoices(c: CanvasRenderingContext2D, light: LightAlong, base: Rgb255, hot: Rgb255): void {
    const { her, you } = waves;
    const reach = H * REACH;
    /** What dips is cut off by as much as something hangs there. */
    const stands = (v: number) => (v > 0 ? v * (1 - now.up) : v);
    if (now.her > 0.01) {
      curve(c, (i) => at(i) + stands(her[i]! * reach * 0.55 * Math.cos(i * 0.02 + t)), 1, light(base, 0.3 * now.a));
      curve(c, (i) => at(i) + stands(her[i]! * reach * -0.6), 1, light(base, 0.22 * now.a));
      curve(c, (i) => at(i) + stands(her[i]! * reach), 1.7, light(hot, 0.95 * now.a), base, 0.9);
    }
    if (now.you > 0.01 && waves.hum > 0.003) curve(c, (i) => at(i) + stands(you[i]! * reach * 1.2), 1.7, light(colours.warm, 0.95), colours.warm, 0.8);
  }

  function drawRun(c: CanvasRenderingContext2D, r: Run): void {
    const colour = r.colour === "warm" ? colours.warm : colours.hot;
    const way = r.to - r.from;
    if (calm) {
      // it does not travel: the whole stretch lights up, and fades
      const [a, b] = [Math.max(0, Math.min(r.from, r.to)) * W, Math.min(1, Math.max(r.from, r.to)) * W];
      c.save();
      c.beginPath();
      c.rect(a, 0, b - a, H);
      c.clip();
      curve(c, at, 3, rgba(colour, 0.8 * (1 - r.at)));
      c.restore();
      return;
    }
    const middle = r.from + way * r.at;
    const tail = Math.min(0.1, Math.abs(way) * 0.6) * Math.sign(way);
    const g = c.createLinearGradient((middle - tail) * W, 0, (middle + tail * 0.35) * W, 0);
    g.addColorStop(0, rgba(colour, 0));
    g.addColorStop(0.8, rgba(colour, 0.95));
    g.addColorStop(1, rgba(colour, 0));
    curve(c, at, 3, g, colour, 0.9);
  }

  /** Where she is a mark, the line has the mark's own weight. */
  function drawMark(c: CanvasRenderingContext2D): void {
    const [from, wide] = [W / 2 - now.mw * 1.5, now.mw * 3];
    const g = c.createLinearGradient(from, 0, from + wide, 0);
    g.addColorStop(0, rgba(colours.cool, 0));
    g.addColorStop(0.166, rgba(colours.cool, now.mark));
    g.addColorStop(0.834, rgba(colours.cool, now.mark));
    g.addColorStop(1, rgba(colours.cool, 0));
    c.save();
    c.beginPath();
    c.rect(from, 0, wide, H);
    c.clip();
    curve(c, at, 1.5 + (now.mh - 1.5) * now.mark, g);
    c.restore();
  }

  function drawApproval(c: CanvasRenderingContext2D): void {
    c.save();
    c.beginPath();
    c.rect(0, 0, W * approved, H);
    c.clip();
    curve(c, at, 3.4, rgba(colours.warm, 0.96), colours.warm, 0.9);
    c.restore();
  }

  /** A thought runs to and fro. */
  function drawThought(c: CanvasRenderingContext2D, base: Rgb255, hot: Rgb255): void {
    const middle = calm ? 0.5 : 0.5 + 0.3 * Math.sin(t * 2.3);
    const g = c.createLinearGradient((middle - 0.16) * W, 0, (middle + 0.16) * W, 0);
    g.addColorStop(0, rgba(base, 0));
    g.addColorStop(0.5, rgba(hot, now.think));
    g.addColorStop(1, rgba(base, 0));
    const ripple = (i: number) => Math.sin(i * 0.6 - t * 16) * 3.2 * now.think * Math.exp(-(((i / (POINTS - 1) - middle) / 0.08) ** 2));
    curve(c, (i) => at(i) + (calm ? 0 : ripple(i)), 2.2, g, base, 0.9);
  }

  return line;
}

type LightAlong = (colour: Rgb255, alpha: number) => CanvasGradient;

/** The line is brightest in its middle and ends in nothing. The middle can step back for a sentence, and it
 *  gives way where a letter stands. */
function lightAlong(c: CanvasRenderingContext2D, s: LineGoals, width: number, open: readonly Span[], soft: number): LightAlong {
  const shape: readonly (readonly [at: number, alpha: number])[] = [
    [0, 0.02],
    [0.22 - 0.1 * s.span, 0.5],
    [0.36, 1 - s.dimMid],
    [0.64, 1 - s.dimMid],
    [0.78 + 0.1 * s.span, 0.5],
    [1, 0.02],
  ];
  const edges = open.flatMap(([from, to]) => [from - soft, from, to, to + soft]).map((px) => px / width);
  const stops = [...new Set([...shape.map((p) => p[0]), ...edges])].filter((p) => p >= 0 && p <= 1).sort((a, b) => a - b);
  const alphas = stops.map((p) => alongShape(shape, p) * underLetters(open, p * width, soft));
  return (colour, alpha) => {
    const g = c.createLinearGradient(0, 0, width, 0);
    stops.forEach((p, i) => g.addColorStop(p, rgba(colour, alpha * alphas[i]!)));
    return g;
  };
}

function alongShape(shape: readonly (readonly [number, number])[], p: number): number {
  const i = Math.max(0, shape.findIndex((s, k) => k > 0 && p <= s[0]) - 1);
  const [a, b] = [shape[i]!, shape[i + 1]!];
  return a[1] + (b[1] - a[1]) * clamp((p - a[0]) / (b[0] - a[0]));
}

function underLetters(open: readonly Span[], px: number, soft: number): number {
  let light = 1;
  for (const [from, to] of open) light = Math.min(light, UNDER_LETTER + (1 - UNDER_LETTER) * clamp(Math.max(from - px, px - to) / soft));
  return light;
}
