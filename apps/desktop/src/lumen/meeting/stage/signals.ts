// What the stage knows, told to a living form in her own words (ADR 0109). Every form reads the same vector;
// its one definition is public/athenas/signal.js, its meaning stands in docs/concepts/athenas/CONTRACT.md. Nothing
// here knows what she looks like, and she knows nothing of the stage.

import type { Light, Part } from "../types";
import type { Rgb } from "./colours";
import { SHAPE, STEPS } from "./speech";
import { clamp } from "./springs";

/** The vector, as the beings read it. Angles are degrees, places are points of her picture. */
export interface Vector {
  t: number;
  dt: number;
  wake: number;
  head: { yaw: number; pitch: number; roll: number };
  eyes: { left: number; right: number; x: number; y: number };
  brow: number;
  mouth: { open: number; wide: number; round: number; press: number; teeth: number };
  voice: { on: number; loud: number; beat: number; hist: Float32Array; wave: Float32Array };
  hear: { on: number; loud: number; hist: Float32Array };
  think: number;
  parts: Record<Part, number>;
  touch: { x: number; y: number; on: number };
  /** The person's own sign on the line hops out of the way of words: how far, how high, which way. */
  aside?: [number, number, number];
  light: Record<Light, number>;
  col: Record<"bg" | "ink" | "cool" | "hot" | "you", number[]>;
  calm: boolean;
  detail: number;
}

/** What the stage knows at this moment. */
export interface Moment {
  dt: number;
  /** Radians: yaw to the right, pitch down, roll. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Where the eyes look from the head, right and up. */
  eyes: readonly [number, number];
  /** Her lids as the stage wants them, and the blink on top: 1 closed. */
  lid: number;
  blink: number;
  brow: number;
  nodding: number;
  /** The mouth's shape (speech.ts), how loud she is, the stress that just was, and her voice travelling. */
  shape: Float32Array;
  talking: boolean;
  loud: number;
  beat: number;
  heard: Float32Array;
  wave: Float32Array | null;
  /** How loud the person is who speaks to her. */
  you: number;
  think: number;
  parts: Readonly<Record<Part, number>>;
  /** The pointer in points of her picture, and how strongly it counts. */
  touch: readonly [number, number, number];
  /** The light she stands in, which is her own window's while the page has another one. */
  light: Light;
  colours: { bg: Rgb | readonly number[]; cool: Rgb | readonly number[]; hot: Rgb | readonly number[]; you: Rgb };
  /** The page changes its light and this form is on her way out: she keeps the colours she had. */
  leaving: boolean;
  calm: boolean;
  detail: number;
}

const DEGREES = 57.3;
/** The eye is at its end here. */
const EYE = { x: 0.34, y: 0.3 };
/** Steps a second in which the person's loudness is remembered. */
const HEARD_RATE = 40;

const shapeOf = (m: Float32Array, name: (typeof SHAPE)[number]) => m[SHAPE.indexOf(name)]!;
/** The share to go in `dt` towards a goal that is reached at this rate. */
const towards = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);

export class Teller {
  private step = 0;
  /** The next light is hers at once, not little by little. */
  private atOnce = true;

  constructor(readonly s: Vector) {}

  /** The page changed its light in one moment, and she with it. */
  relight(): void {
    this.atOnce = true;
  }

  /** She takes over from another form of herself: voice and ears go on where they were. */
  follow(other: Vector): void {
    const { s } = this;
    s.t = other.t;
    for (const k of ["voice", "hear"] as const) {
      s[k].on = other[k].on;
      s[k].loud = other[k].loud;
      s[k].hist.set(other[k].hist);
    }
  }

  tell(m: Moment): void {
    const { s } = this;
    s.dt = m.dt;
    s.t += m.dt;
    s.calm = m.calm;
    s.detail = m.detail;
    s.think = clamp(m.think);
    this.head(m);
    this.mouth(m);
    this.voice(m);
    this.hear(m);
    for (const k in s.parts) s.parts[k as Part] = clamp(m.parts[k as Part] ?? 1);
    [s.touch.x, s.touch.y, s.touch.on] = m.touch;
    this.light(m);
  }

  private head(m: Moment): void {
    const { s } = this;
    s.head.yaw = m.yaw * DEGREES;
    s.head.pitch = -m.pitch * DEGREES;
    s.head.roll = -m.roll * DEGREES;
    s.eyes.x = clamp(m.eyes[0] / EYE.x, -1, 1);
    s.eyes.y = clamp(m.eyes[1] / EYE.y, -1, 1);
    // a blink closes what is open, and lids come down with a look downwards
    const lid = Math.max(m.lid, m.blink * (1 - m.lid * 0.5));
    const under = Math.max(0, -Math.asin(clamp(m.eyes[1], -1, 1)));
    s.eyes.left = s.eyes.right = clamp(lid + under * 0.9 * (1 - lid));
    s.brow = clamp(Math.max(0, m.brow) * 0.8 + m.nodding * 3 - Math.max(0, -m.brow) * 0.5, -1, 1);
  }

  private mouth(m: Moment): void {
    const { mouth } = this.s;
    const press = clamp(Math.max(shapeOf(m.shape, "press") / 0.5, shapeOf(m.shape, "rollLow") / 1.2));
    mouth.press = press;
    // pressed lips are closed, however loud she is: that is what the eye checks
    mouth.open = clamp((shapeOf(m.shape, "jaw") / 0.5) * (0.62 + m.loud * 0.72)) * (1 - 0.92 * clamp((press - 0.35) / 0.5));
    mouth.round = clamp(Math.max(shapeOf(m.shape, "funnel"), shapeOf(m.shape, "pucker")) * 1.95);
    mouth.wide = clamp(shapeOf(m.shape, "stretch") * 2.2 + shapeOf(m.shape, "corners") * 0.8);
    mouth.teeth = clamp((shapeOf(m.shape, "upper") + shapeOf(m.shape, "lower")) * 1.6);
  }

  private voice(m: Moment): void {
    const { voice } = this.s;
    // before she has a mind her voice is heard, but her lips are still
    const says = m.talking || m.loud > 0.04;
    voice.on += ((says ? 1 : 0) - voice.on) * towards(says ? 14 : 4.5, m.dt);
    voice.loud = m.loud;
    voice.beat = m.beat;
    // the stage remembers forty steps, she reads sixty-four of about the same length
    for (let i = 0; i < voice.hist.length; i++) {
      const at = i * 1.05;
      const k = Math.floor(at);
      voice.hist[i] = k < STEPS - 1 ? m.heard[k]! + (m.heard[k + 1]! - m.heard[k]!) * (at - k) : 0;
    }
    const from = m.wave ? (m.wave.length - voice.wave.length) >> 1 : 0;
    for (let i = 0; i < voice.wave.length; i++) voice.wave[i] = m.wave ? clamp(m.wave[from + i] ?? 0, -1, 1) : 0;
  }

  private hear(m: Moment): void {
    const { hear } = this.s;
    const you = clamp(m.you * 6);
    hear.on += ((you > 0.05 ? 1 : 0) - hear.on) * towards(6, m.dt);
    hear.loud += (clamp(m.you * 1.4) - hear.loud) * towards(24, m.dt);
    this.step += m.dt * HEARD_RATE;
    while (this.step >= 1) {
      this.step--;
      hear.hist.copyWithin(1, 0, hear.hist.length - 1);
      hear.hist[0] = hear.loud;
    }
  }

  private light(m: Moment): void {
    const { light, col } = this.s;
    const near = this.atOnce ? 1 : towards(4, m.dt);
    this.atOnce = false;
    for (const k in light) light[k as Light] += ((k === m.light ? 1 : 0) - light[k as Light]) * near;
    if (!m.leaving) for (const k of ["bg", "cool", "hot"] as const) for (let i = 0; i < 3; i++) col[k][i] = m.colours[k][i]!;
    for (let i = 0; i < 3; i++) col.you[i] = m.colours.you[i]!;
  }
}
