// The parts of her that can still be open (ADR 0113). Each is a number from 0, only a hint of her there, to
// 1, decided. A single one fills up where it is; all of them together are decided by the line itself, which
// passes through her and leaves each part done, or open, as it reaches it.

import type { Part } from "../types";
import { ease, smooth } from "./springs";

export const PARTS: readonly Part[] = ["mind", "eyes", "voice", "tone", "hear", "draw"];

/** How high each part sits in her, in units of her world: the order the line reaches them in. */
const HEIGHT: Record<Part, number> = { mind: 11.6, eyes: 3.4, voice: -4, tone: -13, hear: 0.6, draw: -1.4 };
/** Where the line comes from and where it leaves her. */
const BELOW = -17;
const ABOVE = 23;
const UP_SECONDS = 2.1;
const DOWN_SECONDS = 1.5;
/** A part that is decided fills up at this rate. */
const FILL = 2.1;

interface Sweep {
  t: number;
  up: boolean;
  /** Parts that were set by hand meanwhile keep what they were given. */
  byHand: Set<Part>;
}

export class Parts {
  readonly now: Record<Part, number> = { mind: 0, eyes: 0, voice: 0, tone: 0, hear: 0, draw: 0 };
  private readonly goal: Record<Part, number> = { ...this.now };
  private sweep: Sweep | null = null;

  constructor(private readonly calm: boolean) {}

  set(part: Part, on: boolean, now = false): void {
    this.sweep?.byHand.add(part);
    this.goal[part] = on ? 1 : 0;
    if (now) this.now[part] = this.goal[part];
  }

  all(on: boolean, now = false): void {
    this.sweep = null;
    for (const p of PARTS) this.set(p, on, now);
  }

  rise(on: boolean): void {
    if (this.calm) return this.all(on);
    this.sweep = { t: 0, up: on, byHand: new Set() };
  }

  /** Every part where it was going to: a stage that is built again takes it over. */
  goals(): Record<Part, number> {
    return { ...this.goal };
  }

  move(dt: number): void {
    if (this.sweep) this.pass(this.sweep, dt);
    for (const p of PARTS) this.now[p] += (this.goal[p] - this.now[p]) * ease(FILL, dt);
  }

  private pass(s: Sweep, dt: number): void {
    s.t = Math.min(1, s.t + dt / (s.up ? UP_SECONDS : DOWN_SECONDS));
    const way = smooth(0, 1, s.t);
    const line = s.up ? BELOW + (ABOVE - BELOW) * way : ABOVE - (ABOVE - BELOW) * way;
    for (const p of PARTS) {
      if (s.byHand.has(p)) continue;
      if (s.up ? HEIGHT[p] <= line : HEIGHT[p] >= line) this.goal[p] = s.up ? 1 : 0;
    }
    if (s.t >= 1) this.sweep = null;
  }
}
