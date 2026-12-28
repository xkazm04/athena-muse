// When she moves and when she stands still (ADR 0116). Every picture of her is work for the graphics card, and the
// app stands open all day. So she is awake while somebody is there or she has something to do; then her time slows
// down until it stands, and nothing is drawn any more. Now and then she moves for a moment, as somebody does who
// waits. Nothing here knows how she looks, or what a clock is: it is told how much time has gone by.

export interface Pace {
  /** Seconds she stays awake after a hand or a key. */
  stays: number;
  /** How long one of her own small movements takes, and the least and the most time between two of them. */
  gesture: number;
  between: readonly [least: number, most: number];
}

/** Seconds from awake to standing still, and back. */
export const SLOWS = 1.2;
const WAKES = 0.35;
/** Slower than this she stands. */
const STANDS = 0.012;

export class Rest {
  private left: number;
  private pace = 1;

  constructor(private readonly how: Pace) {
    this.left = how.stays;
  }

  /** Somebody is there, or something is asked of her: she is awake for so many seconds from now on at least. */
  wake(seconds: number = this.how.stays): void {
    this.left = Math.max(this.left, seconds);
  }

  /** So many seconds went by. Answers how fast her time goes now: 1 as ours, 0 it stands. */
  move(seconds: number, busy: boolean): number {
    if (busy) this.left = Math.max(this.left, 0.4);
    this.left = Math.max(0, this.left - seconds);
    const up = this.left > 0;
    // slow at both ends would take too long to be seen: it only fades out softly
    this.pace = up ? Math.min(1, this.pace + seconds / WAKES) : this.pace * Math.exp((-seconds * 3.2) / SLOWS);
    if (!up && this.pace < STANDS) this.pace = 0;
    return this.pace;
  }

  get stands(): boolean {
    return this.pace === 0 && this.left === 0;
  }

  /** Seconds until she moves by herself again; `chance` from 0 to 1. */
  pause(chance: number): number {
    const [least, most] = this.how.between;
    return least + (most - least) * chance;
  }

  /** One of her own small movements begins. */
  stir(): void {
    this.wake(this.how.gesture);
  }
}
