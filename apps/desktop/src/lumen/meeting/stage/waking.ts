// How a living form wakes up and falls asleep on the stage (ADR 0109). She takes her own time for it: the stage
// only says that she should. When the stage itself jumps, she jumps with it. Asked for less movement there is
// nothing to watch: she goes dark for a moment and is awake, or asleep.

import { clamp, smooth } from "./springs";

/** Seconds from asleep to awake, and back, while nobody else is involved. */
const RISE = 2.8;
const DOWN = 2.4;
/** Seconds of the dark moment in which she changes when little should move. */
const DIP = 0.7;

/** One form gives way to another: the one is up or down by now, and how long her way there takes. */
export interface Change {
  up: 0 | 1;
  down: number;
  rise: number;
}

export interface Wish {
  /** How much of her is there: about .2 asleep on the line, 1 here. And where that is going. */
  show: number;
  goal: number;
  /** How far a touch wakes her while she sleeps. */
  stir: number;
  change: Change | null;
  calm: boolean;
}

/** From lying there to being here: the first part of `show` only brings her onto the line. */
export const gathered = (show: number): number => smooth(0, 1, clamp((show - 0.22) / 0.76));

export class Waking {
  /** 0 asleep, 1 awake. */
  wake = 0;
  /** 1, except in the dark moment. */
  light = 1;
  private dip = 1;
  private to = 0;
  /** What was there last time; null before the first. */
  private there: number | null = null;
  private begins = false;

  /** She is about to come onto the stage: asleep, or as awake as the form she takes over from. */
  begin(from?: Waking): void {
    this.wake = from?.wake ?? 0;
    this.to = from?.to ?? 0;
    this.dip = this.light = 1;
    this.there = null;
    this.begins = true;
  }

  /** `gap`: she was not drawn for a while. */
  move(dt: number, w: Wish, gap = false): void {
    const there = gathered(w.show);
    const goal = w.change ? w.change.up : w.calm ? (w.goal > 0.21 ? 1 : 0) : there > 0.02 ? 1 : clamp(w.stir);
    if (this.begins) {
      this.begins = false;
      if (w.calm && w.change) this.wake = 1;
    } else if (this.there === null || Math.abs(there - this.there) > 0.5 || gap) {
      this.wake = goal;
      this.dip = 1;
    } else if (w.change) {
      if (!w.calm) this.step(goal, dt / w.change.rise, dt / w.change.down);
    } else if (w.calm) this.fade(dt, goal, w.show);
    else this.step(goal, dt / RISE, dt / DOWN);
    this.there = there;
    this.to = goal;
    this.light = w.calm ? Math.abs(2 * this.dip - 1) : 1;
  }

  private step(goal: number, up: number, down: number): void {
    this.wake += clamp(goal - this.wake, -down, up);
  }

  private fade(dt: number, goal: number, show: number): void {
    if (this.to !== goal) this.dip = show > 0.03 ? 0 : 1;
    this.dip = Math.min(1, this.dip + dt / DIP);
    if (this.dip >= 0.5) this.wake = goal;
  }
}
