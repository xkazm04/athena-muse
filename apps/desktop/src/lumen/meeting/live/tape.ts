// What her ears remember: the last thirty seconds of the microphone, and beside them what she played herself at
// the same time. Both also as a picture, one column every 10 ms. Smart Turn reads the picture to say whether a
// thought sounds complete, and the columns of both sounds are compared to know her own voice when it comes back
// from the room (room.ts). It lives in the worker's memory and nowhere else.
//
// Every place in a sound, here and in the files beside this one, is a count of samples since the start.

export const HZ = 16000;
/** Samples the microphone sends at a time: 32 ms. */
export const FRAME = 512;
/** Samples from one column of the picture to the next: 10 ms. */
export const COLUMN = 160;
/** So many columns are kept (12 s), and so many does Smart Turn see (8 s). */
export const COLUMNS = 1200;
const SEEN = 800;
/** The heights of the picture, and the few rough ones in which two sounds are compared. */
const MELS = 80;
export const BANDS = 16;

const MIC = HZ * 30;
const OWN = HZ * 2;
/** 25 ms of sound go into one column. */
const WINDOW = 400;
const BINS = 201;

// ---------- the picture Whisper was trained on, and Smart Turn after it

const COS = new Float32Array(BINS * WINDOW);
const SIN = new Float32Array(BINS * WINDOW);
for (let k = 0; k < BINS; k++)
  for (let n = 0; n < WINDOW; n++) {
    const fade = Math.fround(0.5 - 0.5 * Math.cos((2 * Math.PI * n) / WINDOW));
    const turn = (2 * Math.PI * ((k * n) % WINDOW)) / WINDOW;
    COS[k * WINDOW + n] = Math.cos(turn) * fade;
    SIN[k * WINDOW + n] = Math.sin(turn) * fade;
  }

/** The mel scale: even steps up to 1000 Hz, then even steps of the ear. */
const melToHz = (m: number) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27));
const hzToMel = (hz: number) => (hz < 1000 ? (hz * 3) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));

/** For each height the first bin it hears, and how much of each from there on. */
const BANK = (() => {
  const top = hzToMel(HZ / 2);
  const edge = Array.from({ length: MELS + 2 }, (_, i) => melToHz((top * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, i) => {
    const [low, middle, high] = [edge[i]!, edge[i + 1]!, edge[i + 2]!];
    const share: number[] = [];
    let first = -1;
    for (let k = 0; k < BINS; k++) {
      const hz = (k * HZ) / WINDOW;
      const v = Math.max(0, Math.min((hz - low) / (middle - low), (high - hz) / (high - middle))) * (2 / (high - low));
      if (v <= 0) continue;
      if (first < 0) first = k;
      share.push(v);
    }
    return { first, share: Float32Array.from(share) };
  });
})();

export class Tape {
  /** How much was heard so far. */
  at = 0;
  /** Where she last played something herself, and whether she does so now. */
  played = -1e9;
  playing = false;
  /** How many columns are made. Column c shows the sound around sample c * COLUMN. */
  columns = 0;
  /** The rough bands of each column, of the microphone and of what she played: at (c % COLUMNS) * BANDS. */
  readonly heardBands = new Float32Array(COLUMNS * BANDS);
  readonly ownBands = new Float32Array(COLUMNS * BANDS);

  private readonly mic = new Float32Array(MIC);
  private readonly own = new Float32Array(OWN);
  private readonly mels = new Float32Array(COLUMNS * MELS);
  private readonly power = new Float32Array(COLUMNS);
  private readonly piece = new Float32Array(WINDOW);
  private readonly spectrum = new Float32Array(BINS);
  private readonly one = new Float32Array(MELS);

  /** Takes a frame: 32 ms of the microphone, then the same 32 ms of what she played. Gives back how loud it was. */
  push(frame: Float32Array): number {
    let heard = 0;
    let own = 0;
    for (let i = 0; i < FRAME; i++) {
      const x = frame[i]!;
      const y = frame[FRAME + i] ?? 0;
      this.mic[(this.at + i) % MIC] = x;
      this.own[(this.at + i) % OWN] = y;
      heard += x * x;
      own += y * y;
    }
    this.playing = own > FRAME * 1e-7;
    if (this.playing) this.played = this.at;
    this.at += FRAME;
    return Math.sqrt(heard / FRAME);
  }

  /** Makes the columns that are complete by now. */
  look() {
    for (; this.columns * COLUMN + WINDOW / 2 <= this.at; this.columns++) {
      const middle = this.columns * COLUMN;
      const c = this.columns % COLUMNS;
      this.draw(middle, this.mic, MIC, this.mels, c * MELS);
      let power = 0;
      for (let n = 120; n < 280; n++) power += this.piece[n]! * this.piece[n]!;
      this.power[c] = power;
      this.rough(this.mels, c * MELS, this.heardBands, c * BANDS);
      if (middle - this.played < HZ) {
        this.draw(middle, this.own, OWN, this.one, 0);
        this.rough(this.one, 0, this.ownBands, c * BANDS);
      } else this.ownBands.fill(-5, c * BANDS, (c + 1) * BANDS);
    }
  }

  /** What came in while nobody listened is not looked at. */
  skip() {
    this.columns = Math.max(this.columns, Math.floor(this.at / COLUMN));
  }

  /** The microphone's sound between two places, as far as it is still remembered. */
  span(from: number, to: number): Float32Array {
    const start = Math.max(from, this.at - MIC, 0);
    const out = new Float32Array(Math.max(0, to - start));
    for (let i = 0; i < out.length; i++) out[i] = this.mic[(start + i) % MIC]!;
    return out;
  }

  /** The picture for Smart Turn: 80 heights by 800 columns, now at the right edge, silence before `from`. */
  picture(from: number): Float32Array {
    const end = this.columns;
    const start = end - SEEN;
    const first = Math.max(Math.ceil(from / COLUMN), 0);
    let power = 0;
    for (let c = Math.max(start, first); c < end; c++) power += this.power[c % COLUMNS]!;
    const even = 1 / (power / (SEEN * COLUMN) + 1e-7); // as if everybody spoke equally loud
    const out = new Float32Array(MELS * SEEN);
    let most = -10;
    for (let i = 0; i < SEEN; i++) {
      const c = start + i;
      for (let m = 0; m < MELS; m++) {
        const v = Math.log10(Math.max(c >= first ? this.mels[(c % COLUMNS) * MELS + m]! * even : 0, 1e-10));
        out[m * SEEN + i] = v;
        if (v > most) most = v;
      }
    }
    for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i]!, most - 8) + 4) / 4;
    return out;
  }

  /** One column of a sound: how strong each height is around its middle. */
  private draw(middle: number, sound: Float32Array, length: number, to: Float32Array, at: number) {
    const { piece, spectrum } = this;
    for (let n = 0; n < WINDOW; n++) {
      const i = middle - WINDOW / 2 + n;
      piece[n] = i < 0 ? 0 : sound[i % length]!;
    }
    for (let k = 0, o = 0; k < BINS; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < WINDOW; n++, o++) {
        re += piece[n]! * COS[o]!;
        im += piece[n]! * SIN[o]!;
      }
      spectrum[k] = re * re + im * im;
    }
    BANK.forEach(({ first, share }, i) => {
      let sum = 0;
      for (let j = 0; j < share.length; j++) sum += share[j]! * spectrum[first + j]!;
      to[at + i] = sum;
    });
  }

  private rough(from: Float32Array, at: number, to: Float32Array, out: number) {
    const each = MELS / BANDS;
    for (let b = 0; b < BANDS; b++) {
      let sum = 0;
      for (let i = 0; i < each; i++) sum += from[at + b * each + i]!;
      to[out + b] = Math.log10(sum + 1e-5);
    }
  }
}
