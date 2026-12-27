// How much is drawn (ADR 0113). Nobody asks which card a computer has: how long its pictures take says it better.
// After one slow stretch less is drawn, first in her, then fewer pixels, then she is drawn less often. More is
// tried again only after several quick stretches, and what failed once has to wait much longer the next time, so
// nothing ever goes to and fro. Between slow and quick lies a band in which everything stays as it is.

export interface Level {
  /** What a living form leaves out: 0 nothing, 1 some, 2 all that can be. */
  detail: 0 | 1 | 2;
  /** The share of the window's own pixels, along one side. */
  share: number;
  /** She is drawn with every so-many-eth picture of the screen. The line and the words keep their pace. */
  every: 1 | 2 | 3;
  /** The line has no light around it. */
  plain: boolean;
}

export const LEVELS: readonly Level[] = [
  { detail: 0, share: 1, every: 1, plain: false },
  { detail: 1, share: 1, every: 1, plain: false },
  { detail: 1, share: 0.8, every: 1, plain: false },
  { detail: 1, share: 0.6, every: 1, plain: false },
  { detail: 2, share: 0.6, every: 1, plain: false },
  { detail: 2, share: 0.6, every: 2, plain: true },
  { detail: 2, share: 0.6, every: 3, plain: true },
];
/** Where nothing but the processor draws, everything else would only be tried in vain. */
export const SOFT = LEVELS.length - 1;

/** Seconds of one stretch; the first ones are shorter, because a slow start is the worst of all. */
const STRETCH = 1.2;
const FIRST = 0.5;
const FIRST_ONES = 3;
/** Seconds for one picture, on average: above is slow, below is quick. Between them nothing changes. */
const SLOW = 0.026;
const QUICK = 0.019;
/** So slow that one step is not enough, and so slow that only the last one is. */
const VERY_SLOW = 0.045;
const HOPELESS = 0.15;
/** Quick stretches in a row before more is tried, and how much longer it takes after it failed. */
const PATIENCE = 6;
const LONGER = 4;
const LONGEST = 400;
/** Seconds after a change that say nothing yet. */
const SETTLE = 0.35;
/** A picture that took this long was no picture: something was loaded, or the window was moved. But when one follows
 *  the other, the machine is that slow. */
const HITCH = 0.25;
const HITCHES = 3;
/** The slowest pictures of a stretch do not count: a page that also does something else hiccups now and then. */
const COUNTS = 0.85;
/** A screen that shows more pictures than this one needs no more of her than every second one. */
const FAST = 0.0115;

export class Detail {
  private times: number[] = [];
  private sum = 0;
  private settling = SETTLE;
  private stretches = 0;
  private hitches = 0;
  private quick = 0;
  /** For each level: how many quick stretches it takes before it is tried again. */
  private readonly patience = LEVELS.map(() => PATIENCE);
  /** The last step was one up, and it has not proved itself yet. */
  private trying = false;
  private fast = false;

  constructor(private at = 0) {}

  get level(): number {
    return this.at;
  }
  get now(): Level {
    const l = LEVELS[this.at]!;
    return this.fast && l.every === 1 ? { ...l, every: 2 } : l;
  }

  start(at: number): void {
    this.at = at;
    this.forget();
  }

  /** What was measured so far says nothing about what comes now: another size, another light, a hidden window. */
  forget(): void {
    this.times = [];
    this.sum = 0;
    this.settling = SETTLE;
  }

  /** One picture of the screen took so many seconds. True when the level has changed. */
  seen(seconds: number): boolean {
    this.hitches = seconds > HITCH ? this.hitches + 1 : 0;
    if (this.hitches && this.hitches < HITCHES) return false;
    if (this.settling > 0) {
      this.settling -= seconds;
      return false;
    }
    this.times.push(seconds);
    this.sum += seconds;
    if (this.sum < (this.stretches < FIRST_ONES ? FIRST : STRETCH)) return false;
    const mean = usual(this.times);
    this.times = [];
    this.sum = 0;
    this.stretches += 1;
    this.fast = mean < FAST || (this.fast && mean < FAST * 1.2);
    return this.judge(mean);
  }

  private judge(mean: number): boolean {
    if (mean > SLOW) {
      this.quick = 0;
      if (this.trying) this.patience[this.at] = Math.min(LONGEST, this.patience[this.at]! * LONGER);
      this.trying = false;
      return this.go(mean > HOPELESS ? SOFT : this.at + (mean > VERY_SLOW ? 2 : 1));
    }
    if (mean > QUICK) {
      this.quick = 0;
      return false;
    }
    this.quick += 1;
    // it has held for as long as it takes to try the next one: it is no trial any more
    if (this.trying && this.quick >= PATIENCE) this.trying = false;
    if (!this.at || this.quick < this.patience[this.at - 1]!) return false;
    this.trying = true;
    this.quick = 0;
    return this.go(this.at - 1);
  }

  private go(to: number): boolean {
    const next = Math.max(0, Math.min(LEVELS.length - 1, to));
    if (next === this.at) return false;
    this.at = next;
    this.settling = SETTLE;
    return true;
  }
}

/** The mean of all but the slowest. */
function usual(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(times.length * COUNTS)));
  return sorted.reduce((a, b) => a + b, 0) / sorted.length;
}
