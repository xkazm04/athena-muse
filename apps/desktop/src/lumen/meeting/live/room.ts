// Her own voice, coming back from the room. What the microphone hears is compared with what she played, up to
// half a second earlier: band by band, how both rise and fall. 1 is the same, two different voices are near 0.
//
// Over a moment as short as a "yes", two voices can look alike by chance. Two things help. An echo is always
// equally late: the first clear one shows how late, and from then on only that delay counts. And with headphones,
// or where the window takes the echo away itself, nothing comes back at all: that is measured while she speaks
// and nobody else does, and then any voice is somebody's.

import { BANDS, COLUMN, COLUMNS, HZ, type Tape } from "./tape";

/** The longest an echo is late, in columns of 10 ms. */
const LATEST = 50;

export class Room {
  /** Her voice comes back here: yes, no, or not known yet. */
  echo: boolean | null = null;

  private late: number | null = null;
  private guess: number | null = null;
  private again = 0;
  private none = 0;
  /** How alike her own voice usually looks here. */
  private clear: number | null = null;
  private spoken = 0;
  private idle = 0;

  constructor(private readonly tape: Tape) {}

  /** After each frame: does she go on speaking? */
  follow() {
    this.spoken = this.tape.playing ? Math.min(40, this.spoken + 1) : Math.max(0, this.spoken - 1);
  }

  /**
   * While nobody else speaks: listens to the room, once she has spoken for a second, and then every fifth time.
   * True when it has learned whether her voice comes back. `last`: where somebody's speech was last heard.
   */
  listen(last: number): boolean {
    if (this.spoken <= 28 || this.tape.columns <= 120 + LATEST || ++this.idle % 5) return false;
    const was = this.echo;
    const [v, late] = this.alike(120, -2, LATEST);
    // while somebody's "okay" is still in what is compared, it looks as if nothing came back: that proves nothing
    const alone = this.tape.at - last > HZ * 1.3;
    if (v > 0.64) this.usual(v);
    if (v > 0.55) {
      this.again = this.guess !== null && Math.abs(late - this.guess) < 3 ? this.again + 1 : 1;
      this.guess = late;
      this.echo = true;
      this.none = 0;
      // Among fifty delays one always fits a little, up to 0.65. So a delay that is known is not given up for
      // another one, unless that one is as clear as her own voice, or keeps coming back.
      if (this.late === null || Math.abs(late - this.late) < 3 || v > 0.78 || (alone && this.again > 4)) this.late = late;
    } else if (v < 0.35) {
      if (alone && ++this.none > 1) {
        this.echo = false;
        this.late = null;
      }
    } else this.none = 0;
    return this.echo !== was;
  }

  /** How alike the thought that began at `voice` is to her own voice; null while there is too little of it. */
  likeness(voice: number): number | null {
    const n = Math.min(80, this.tape.columns - 1 - Math.max(60, Math.floor(voice / COLUMN) - 4));
    if (n < (this.late === null ? 30 : 14)) return null;
    const [v, late] = this.late === null ? this.alike(n, -2, LATEST) : this.alike(n, this.late - 3, this.late + 3);
    if (this.late === null && n > 44 && v > 0.78) this.late = late;
    return v;
  }

  /** Remembers how clear her own voice is here. */
  usual(v: number) {
    this.clear = this.clear === null ? v : this.clear + (v - this.clear) * 0.15;
  }

  /** Her echo is known well enough, and she has just been speaking: a quarter of a second then tells who it is. */
  get known(): boolean {
    return !!this.echo && this.late !== null && this.clear !== null && this.tape.at - this.tape.played < HZ / 2;
  }

  /**
   * Nobody but her in the quarter of a second before column `end`. Where her voice comes back it never gets
   * quiet while she speaks; there, quiet means this. So what she goes on saying after somebody's "okay" is not
   * written down as theirs, and neither is what she said just before it.
   *
   * Measured with recordings, 260 ms at a time: only her 0.84 in the middle with a slight echo, 0.93 with a loud
   * one, 0.98 with a very loud one; somebody else at most 0.67, 0.69, 0.85. So the limit goes with the room.
   */
  onlyHer(end = this.tape.columns - 1): boolean {
    if (this.late === null) return false;
    return this.alike(26, this.late - 2, this.late + 2, end)[0] > Math.max(0.7, (this.clear ?? 0) - 0.13);
  }

  /** Somebody spoke until column `last`, or only she went on: the column where they really ended. */
  endOf(last: number, first: number): number {
    let end = last;
    while (end > first && last - end < 120 && this.onlyHer(end)) end -= 3;
    return end;
  }

  /** Where somebody began to speak over her, as a place in the sound; null when that was long ago. */
  beginning(): number | null {
    const now = this.tape.columns - 1;
    let from = now;
    while (now - from < 90 && !this.onlyHer(from)) from -= 3;
    return now - from < 90 ? (from - 8) * COLUMN : null;
  }

  /** Her own voice was taken for somebody's: how it comes back is to be learned again. */
  relearn() {
    this.late = null;
    this.echo = null;
  }

  /** The best likeness of the `n` columns before `end` to what she played `from` to `to` columns earlier, and how much earlier. */
  private alike(n: number, from: number, to: number, end = this.tape.columns - 1): [best: number, late: number] {
    const { heardBands, ownBands } = this.tape;
    let best = 0;
    let late = 0;
    for (let lag = from; lag <= to; lag++) {
      let xy = 0;
      let xx = 0;
      let yy = 0;
      for (let b = 0; b < BANDS; b++) {
        let meanX = 0;
        let meanY = 0;
        for (let i = 0; i < n; i++) {
          meanX += heardBands[((end - i) % COLUMNS) * BANDS + b]!;
          meanY += ownBands[((end - i - Math.max(lag, -i)) % COLUMNS) * BANDS + b]!; // never later than now
        }
        meanX /= n;
        meanY /= n;
        for (let i = 0; i < n; i++) {
          const x = heardBands[((end - i) % COLUMNS) * BANDS + b]! - meanX;
          const y = ownBands[((end - i - Math.max(lag, -i)) % COLUMNS) * BANDS + b]! - meanY;
          xy += x * y;
          xx += x * x;
          yy += y * y;
        }
      }
      const v = yy > n * BANDS * 0.02 ? xy / Math.sqrt(xx * yy + 1e-9) : 0;
      if (v > best) [best, late] = [v, lag];
    }
    return [best, late];
  }
}

/**
 * Whose voice is it? `likes`: how alike the last six moments of this thought were to what she plays, the newest
 * last. `was`: what was thought so far (null: nothing yet). True: hers. False: somebody's.
 *
 * Measured in Chrome with made-up people: her own voice 0.73 to 0.99, a very faint one 0.65 to 0.87, somebody
 * else 0.28 on average and never above 0.63. So three in a row above 0.64 are hers, even where nothing came back
 * until now (somebody has unplugged the headphones). And so are six above 0.52 on average, as long as nothing is
 * decided: once she has found herself, a loud person looks like that, too.
 */
export function whose(likes: readonly number[], was: boolean | null, echo: boolean | null): boolean | null {
  const newest = likes.at(-1);
  if (newest === undefined) return was;
  const three = likes.slice(-3);
  const most = Math.max(...three);
  if (newest < 0.45) return false;
  if (most > (echo === false ? 0.88 : 0.68)) return true;
  if (three.length > 2 && Math.min(...three) > 0.64) return true;
  if (was === null && likes.length > 5 && likes.reduce((a, b) => a + b) > 3.12) return true;
  if (three.length > 2 && most < 0.6) return false;
  return was;
}
