// The person's own sign on the line: the amber bird of the flock (ADR 0109). While a sentence lies where it sits,
// it hops aside, in as many hops as the way needs. A moment after the words are gone it comes back.

import type { Box } from "../types";
import type { Lying } from "./painter";
import { clamp, smooth } from "./springs";

/** Where it sits, in points of her picture, and how much room it takes to the left, to the right and upwards. */
export type Seat = readonly [x: number, line: number, left: number, right: number, up: number];

/** Px it keeps between itself and the words, and to the border of the window. */
const AIR = 22;
const BORDER = 6;
/** Points of her picture: a shorter way is not worth a hop, and one hop goes no further than this. */
const NEAR = 14;
const FAR = 88;
const HOP_SECONDS = 0.17;
const COMES_BACK_AFTER = 0.8;

export class Hop {
  private at = 0;
  private from = 0;
  private to = 0;
  /** 0 to 1 over one hop; 1 while it sits. */
  private way = 1;
  private free = 0;

  /** How far it is from its seat, how high over the line, and which way it goes. `words`: null when none lie there. */
  move(dt: number, seat: Seat, lying: Lying, words: Box | null, how: { width: number; ratio: number; calm: boolean }): [number, number, number] {
    const goal = words ? this.room(seat, lying, words, how) : 0;
    if (how.calm) {
      this.at = goal;
      this.way = 1;
    } else if (this.way < 1) {
      this.way = Math.min(1, this.way + dt / HOP_SECONDS);
      this.at = this.from + (this.to - this.from) * smooth(0, 1, this.way);
    } else this.start(dt, goal);
    const jump = this.to - this.from;
    const up = this.way < 1 ? 4 * this.way * (1 - this.way) * (9 + 0.14 * Math.abs(jump)) : 0;
    return [this.at, up, jump];
  }

  private start(dt: number, goal: number): void {
    const way = goal - this.at;
    const far = Math.abs(way);
    this.free = goal || far < NEAR ? 0 : this.free + dt;
    if (far <= NEAR || (!goal && this.free <= COMES_BACK_AFTER)) return;
    this.from = this.at;
    this.to = this.at + way / Math.ceil(far / FAR);
    this.way = 0;
  }

  /** The nearest free place beside the words; 0 when they are not in its way, or there is none. */
  private room([x, line, left, right, up]: Seat, [ox, oy, k]: Lying, words: Box, { width, ratio }: { width: number; ratio: number }): number {
    const here = ox + x * k;
    const foot = oy + line * k;
    const air = AIR * ratio;
    if (words.bottom <= foot - up * k || words.top >= foot) return 0;
    if (here + right * k + air <= words.left || here - left * k - air >= words.right) return 0;
    const before = words.left - air - right * k;
    const after = words.right + air + left * k;
    const free = [
      ...(before - left * k > BORDER * ratio ? [before] : []),
      ...(after + right * k < width - BORDER * ratio ? [after] : []),
    ].sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
    return free[0] === undefined ? 0 : clamp((free[0] - here) / k, -4000, 4000);
  }
}
