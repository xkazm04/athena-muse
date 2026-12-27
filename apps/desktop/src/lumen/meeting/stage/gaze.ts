// Where she looks, and what follows from it (ADR 0113). The eyes jump and hold, the head comes after them,
// late and only partly, and it is never quite still. She blinks as people do, about 17 times a minute, more
// while she speaks. A stressed word is a small nod. All angles are radians: yaw to the right, pitch down, roll.

import type { Point, StageGoals } from "../types";
import { EYES } from "./camera";
import { clamp, ease, move, spring } from "./springs";

/** How far away you sit, in units of her world. */
const DISTANCE = 46;
/** The height she looks at when she looks at you. */
const YOU = 3;
/** A being is a picture, not a statue: beyond these angles she would come apart. */
const MOST = { yaw: 0.2, pitch: 0.13 };
/** She turns less than she is asked to, for the same reason. */
const TURN = 0.58;
/** Seconds of a blink: closing, closed, and until it is over. */
const CLOSING = 0.085;
const CLOSED = 0.115;
const OPENING = 0.2;
const OVER = 0.315;

export interface Attention {
  /** The point of her world she looks at, or null for you. */
  at: Point | null;
  talking: boolean;
  loud: number;
  /** A stressed syllable begins, and how strong it is. */
  stress: number;
}

/** Slow movement that never visibly repeats, about -1 to 1. */
const drift = (t: number, seed: number) => Math.sin(t * 0.37 + seed) * 0.5 + Math.sin(t * 0.83 + seed * 2.7) * 0.3 + Math.sin(t * 1.71 + seed * 5.1) * 0.2;

export class Gaze {
  readonly yaw = spring(0, 3.6);
  readonly pitch = spring(0, 3.8);
  readonly roll = spring(0, 2.6);
  /** 0 to 1, one breath in and out in about four seconds. */
  breath = 0;
  /** How far her lids are down because she blinks. */
  blink = 0;
  private readonly eye = { x: 0, y: 0, jumpX: 0, jumpY: 0, next: 0 };
  private readonly bob = { p: 0, v: 0 };
  private readonly lids = { t: -1, next: 1.5, twice: false };
  private t = 0;

  constructor(
    private readonly calm: boolean,
    private readonly random: () => number = Math.random,
  ) {}

  nod(strength: number): void {
    if (!this.calm) this.bob.v += strength * 0.9;
  }

  /** Somebody else has her attention: half the time she blinks on the way there. */
  turned(): void {
    if (this.random() < 0.5) this.lids.next = Math.min(this.lids.next, 0.06);
  }

  /** The end of a sentence is where people blink. */
  silent(): void {
    this.lids.next = Math.min(this.lids.next, 0.1);
  }

  move(dt: number, s: Pick<StageGoals, "hx" | "turn" | "tilt">, a: Attention): void {
    this.t += dt;
    const [toX, toY] = this.look(dt, s.hx, a);
    const { t } = this;
    const lively = this.calm ? 0 : 1;
    const more = a.talking ? 1 : 0;
    this.yaw.goal = TURN * s.turn + toX * 0.42 + lively * (drift(t, 1.3) * 0.035 + more * drift(t * 2.1, 4) * 0.022);
    this.pitch.goal = s.tilt - toY * 0.34 + lively * (drift(t * 0.9, 7.7) * 0.018 + more * drift(t * 1.9, 2) * 0.012);
    this.roll.goal = lively * (drift(t * 0.7, 3.1) * 0.022 + more * drift(t * 1.4, 9) * 0.014) - s.turn * 0.05;
    move(this.yaw, dt);
    move(this.pitch, dt);
    move(this.roll, dt);
    this.yaw.at = clamp(this.yaw.at, -MOST.yaw, MOST.yaw);
    this.pitch.at = clamp(this.pitch.at, -MOST.pitch, MOST.pitch);
    if (a.stress && !this.calm) this.bob.v += a.stress * (0.16 + a.loud * 0.34);
    this.bob.v += (-this.bob.p * 150 - this.bob.v * 17) * dt;
    this.bob.p += this.bob.v * dt;
    this.breath = this.calm ? 0 : Math.sin(t * 1.55) * 0.5 + 0.5;
    this.blinks(dt, a.talking);
  }

  private look(dt: number, hx: number, a: Attention): Point {
    const { eye } = this;
    eye.next -= dt;
    if (eye.next < 0 && !this.calm) {
      eye.next = 0.5 + this.random() * 2;
      const [angle, far] = [this.random() * Math.PI * 2, this.random() * (a.talking ? 1.1 : 0.8)];
      eye.jumpX = Math.cos(angle) * far;
      eye.jumpY = Math.sin(angle) * far * 0.6;
    }
    const [x, y] = a.at ?? [hx, YOU];
    const toX = Math.atan2(x + eye.jumpX - hx, DISTANCE);
    const toY = Math.atan2(y + eye.jumpY - EYES, DISTANCE);
    const near = ease(34, dt);
    eye.x += (toX - eye.x) * near;
    eye.y += (toY - eye.y) * near;
    return [toX, toY];
  }

  private blinks(dt: number, talking: boolean): void {
    const { lids, random } = this;
    lids.next -= dt;
    if (lids.next < 0 && lids.t < 0 && !this.calm) {
      lids.t = 0;
      lids.twice = random() < 0.12;
    }
    if (lids.t < 0) {
      this.blink = 0;
      return;
    }
    lids.t += dt;
    const { t } = lids;
    const shut = clamp(t < CLOSING ? t / CLOSING : t < CLOSED ? 1 : 1 - (t - CLOSED) / OPENING);
    this.blink = shut * shut * (3 - 2 * shut);
    if (t <= OVER) return;
    lids.t = -1;
    lids.next = lids.twice ? 0.12 : talking ? 1.4 + random() * 2.2 : 2.2 + random() * 3.4;
  }

  /** How far the head is down, with the nod and the breath in it. */
  get down(): number {
    return this.pitch.at + this.bob.p * 0.55 - this.breath * 0.006;
  }
  /** How far a nod is under way, for the brows that go with it. */
  get nodding(): number {
    return Math.max(0, this.bob.p);
  }

  /** Where the eyes look, seen from the head: right and up, each about -1 to 1 before the eye is at its end. */
  get eyes(): Point {
    const [ex, ey] = [this.eye.x, this.eye.y];
    const [x, y, z] = [Math.sin(ex) * Math.cos(ey), Math.sin(ey), Math.cos(ex) * Math.cos(ey)];
    const [sy, cy] = [Math.sin(this.yaw.at), Math.cos(this.yaw.at)];
    const [sp, cp] = [Math.sin(this.down), Math.cos(this.down)];
    const [sr, cr] = [Math.sin(this.roll.at), Math.cos(this.roll.at)];
    // turn back the head's own yaw, pitch and roll, one after the other
    const x1 = cy * x - sy * z;
    const z1 = sy * x + cy * z;
    const y1 = cp * y + sp * z1;
    return [cr * x1 + sr * y1, -sr * x1 + cr * y1];
  }

  /** Her mouth in her world: her voice travels outwards from there. */
  mouth(hx: number): Point {
    const [yaw, pitch, roll] = [this.yaw.at, this.down, this.roll.at];
    return [hx + 12.11 * Math.sin(yaw) - 3.1 * Math.sin(roll), 3.1 * Math.cos(roll) - 6 - 12.11 * Math.sin(pitch) + this.breath * 0.07];
  }
}
