// A word that rises out of the line (ADR 0113): her name, the mark, the name you give. Letters that stay
// keep standing, new ones unfold, others fold away. Where a letter stands the line opens, and where it needs
// a crossbar the line stays: that is all the word tells the line.

import type { Box, WordHow } from "../types";
import { type Rgb255, rgba } from "./colours";
import { AIR, barOf, drawFaint, drawGlyph, fromTheRight, type Glyph, glyphs, reachOf, sameGlyph, whenLettersCome, widthOf } from "./letters";

interface Standing extends Glyph {
  width: number;
  x: number;
  goalX: number;
  /** 0 folded into the line, 1 upright. */
  up: number;
  v: number;
  /** How much of its dashes can be seen, where it waits to be written. */
  faint: number;
  stands: boolean;
  /** Seconds until it begins to move. */
  wait: number;
  /** Another letter took its place: it folds away and is gone. */
  gone: boolean;
}

export type Span = [from: number, to: number];

export interface WordPaint {
  letter: Rgb255;
  /** The light around a letter; null on paper, and where the machine is slow. */
  glow: Rgb255 | null;
  /** The colour of what is yours: the caret. */
  yours: Rgb255;
  dpr: number;
  /** Where the line is at `x`. */
  line: (x: number) => number;
}

const HEIGHT = 90;
const FIT = 0.82;
/** Air on both sides of a letter in which the line is open, in letter heights. */
const OPEN = 0.12;
const STIFF = 110;
const DAMP = 21;
/** Seconds the mark takes to give way to the oval that is drawn at its place. */
const FADE = 0.17;
/** T and H stand this far from the middle, in letter heights, before they close into one. */
const CLOSE = 0.19;
const SINK_STEP = 0.045;
/** A letter that waits: how fast its dashes come, how much light they have, and how thin they are beside a written one. */
const COMES = 4.5;
const DIM = 0.72;
const THIN = 0.7;
/** Less than this of a letter is nothing. */
const NONE = 0.004;
/** The caret keeps this far from the last letter, in letter heights. */
const CARET = 0.16;

/** The weight of a stroke for a letter of this height. */
export const strokeOf = (height: number): number => Math.max(1.9, height * 0.026);

export class Word {
  private letters: Standing[] = [];
  private text = "";
  private how: WordHow = {};
  private room = 1;
  /** Where the word begins and ends on the page, from left to right, and the end that new letters come to. */
  private from = 0;
  private to = 0;
  private leftwards = false;
  private caretX = 0;
  private limit = Infinity;
  private fading = 0;
  private t = 0;
  /** Pictures for which it is new although nothing moves: it was set again where it stands. */
  private fresh = 0;
  height = HEIGHT;
  private goalHeight = HEIGHT;
  colour: "hot" | "warm" = "hot";
  caret = false;

  constructor(private readonly calm: boolean) {}

  private get standing(): Standing[] {
    return this.letters.filter((q) => !q.gone);
  }

  set(text: string, how: WordHow, room: number): void {
    // letters that were let go do not come back
    if (this.fading) this.clear();
    const next = glyphs(text);
    const old = this.standing;
    this.text = text;
    this.how = how;
    this.room = room;
    const waits = how.faint === true;
    this.limit = waits ? 0 : Infinity;
    this.caret = how.caret ?? false;
    if (next.length) this.colour = how.col ?? (old.length ? this.colour : "hot");
    const now = this.calm || how.now === true;
    const { spots, height, from, to } = layout(next, how, room);
    if (next.length) this.goalHeight = height;
    // a caret alone stands as high as the letters that will come
    else if (!old.length && how.h !== undefined) this.goalHeight = how.h;
    if (!old.length || now) this.height = this.goalHeight;
    next.forEach((g, i) => {
      const was = old[i];
      const spot = spots[i]!;
      if (was && sameGlyph(was, g)) {
        Object.assign(was, { goalX: spot.x, stands: !waits });
        if (now) was.x = spot.x;
        return;
      }
      if (was) was.gone = true;
      const wait = how.step && !now ? Math.abs(i - (next.length - 1) / 2) * how.step : 0;
      this.letters.push({ ...g, width: spot.width, x: spot.x, goalX: spot.x, up: now && !waits ? 1 : 0, v: 0, faint: now && waits ? 1 : 0, stands: !waits, wait, gone: false });
    });
    for (const q of old.slice(next.length)) q.gone = true;
    if (now) this.letters = this.standing;
    // the letters stand in the order they are read, however late each one came
    this.letters.sort((a, b) => a.goalX - b.goalX);
    this.reach(from, to);
    if (!old.length || now) this.caretX = this.end;
    whenLettersCome(next, () => this.text === text && this.lay());
  }

  private reach(from: number, to: number): void {
    [this.from, this.to] = [from, to];
    this.leftwards = fromTheRight(this.text);
  }
  private get end(): number {
    return this.leftwards ? this.from : this.to;
  }

  /** Only so many of the letters stand; the others wait folded where they belong. */
  spell(letters: number): void {
    this.limit = letters;
    this.standing.forEach((q, i) => {
      q.stands = i < letters;
      if (this.calm) q.up = q.stands ? 1 : 0;
    });
  }

  /** A window of another size: the letters stay in its middle. */
  resize(room: number): void {
    if (room === this.room) return;
    this.room = room;
    this.lay();
  }

  /** Every letter stands where it belongs at once. */
  private lay(): void {
    const { spots, height, from, to } = layout(glyphs(this.text), this.how, this.room);
    if (spots.length) this.height = this.goalHeight = height;
    this.standing.forEach((q, i) => {
      const spot = spots[i];
      if (spot) Object.assign(q, { x: spot.x, goalX: spot.x, width: spot.width });
    });
    this.reach(from, to);
    this.caretX = this.end;
    this.fresh = 2;
  }

  /** T and H move together, the others sink. True when the word has the two. */
  close(): boolean {
    const all = this.standing;
    const t = all.findIndex((q, i) => q.c === "T" && all[i + 1]?.c === "H");
    if (t < 0) return false;
    all.filter((_, i) => i !== t && i !== t + 1).forEach((q, i) => Object.assign(q, { stands: false, wait: i * SINK_STEP }));
    all[t]!.goalX = this.room / 2 - this.goalHeight * CLOSE;
    all[t + 1]!.goalX = this.room / 2 + this.goalHeight * CLOSE;
    return true;
  }

  /** The letters are let go. What takes their place is already there, so they only fade where they stand. */
  drop(): void {
    this.caret = false;
    if (this.calm || !this.letters.length) this.clear();
    else if (!this.fading) this.fading = FADE;
  }
  private clear(): void {
    this.letters = [];
    this.text = "";
    this.fading = 0;
  }

  /** Where the letters are going to stand, around the line at `y`. */
  box(y: number): Box | null {
    const all = this.fading ? [] : this.standing.filter((q) => this.how.faint || q.stands || q.up > NONE);
    const first = all[0];
    if (!first) return null;
    const h = this.goalHeight;
    const right = !this.how.faint && this.limit < this.standing.length ? all[all.length - 1]!.goalX + all[all.length - 1]!.width * h * 0.5 : this.to;
    return { left: first.goalX - (first.width / 2 + 0.2) * h, top: y - h * 0.56, right: right + 0.3 * h, bottom: y + h * 0.56 };
  }

  move(dt: number): void {
    this.t += dt;
    this.fresh = Math.max(0, this.fresh - 1);
    if (this.fading && (this.fading = Math.max(0, this.fading - dt)) === 0) this.clear();
    const near = this.calm ? 1 : Math.min(1, dt * 10);
    this.height += (this.goalHeight - this.height) * near;
    this.caretX += (this.end - this.caretX) * (this.calm ? 1 : Math.min(1, dt * 14));
    const h = Math.min(dt, 0.033);
    for (const q of this.letters) {
      q.faint += (this.goalOfDashes(q) - q.faint) * (this.calm ? 1 : Math.min(1, dt * COMES));
      if (q.wait > 0) {
        q.wait -= dt;
        continue;
      }
      const goal = q.stands && !q.gone ? 1 : 0;
      q.v += ((goal - q.up) * STIFF - DAMP * q.v) * h;
      q.up = Math.max(0, Math.min(1.02, q.up + q.v * h));
      q.x += (q.goalX - q.x) * near;
    }
    this.letters = this.letters.filter((q) => !q.gone || q.up > 0.01 || q.faint > 0.01);
  }
  private goalOfDashes(q: Standing): number {
    return this.how.faint && !q.gone ? 1 : 0;
  }

  get resting(): boolean {
    if (this.fresh || this.caret || this.fading || Math.abs(this.goalHeight - this.height) > 0.05) return false;
    return this.letters.every((q) => {
      const goal = q.stands ? 1 : 0;
      return !q.gone && q.wait <= 0 && Math.abs(goal - q.up) < 0.001 && Math.abs(q.v) < 0.01 && Math.abs(q.goalX - q.x) < 0.05 && Math.abs(this.goalOfDashes(q) - q.faint) < NONE;
    });
  }
  get empty(): boolean {
    return !this.letters.length;
  }

  /** Where the line gives way to a letter, and where it stays as its bar. */
  gaps(): { open: Span[]; bars: Span[] } {
    const h = this.height;
    const here = this.fading ? this.fading / FADE : 1;
    const open: Span[] = [];
    const bars: Span[] = [];
    for (const q of this.letters) {
      const written = q.up >= NONE;
      if (!written && q.faint < NONE) continue;
      const left = q.x - (q.width / 2 + OPEN) * h;
      const right = q.x + (q.width / 2 + OPEN) * h;
      const part = (from: number, to: number) => {
        const half = ((to - from) / 2) * Math.max(Math.min(1, q.up * 1.15), q.faint) * here;
        if (half > 0.2) open.push([(from + to) / 2 - half, (from + to) / 2 + half]);
      };
      const bar = written ? barOf(q.c) : undefined;
      if (!bar) part(left, right);
      else {
        part(left, q.x + bar[0] * h);
        part(q.x + bar[1] * h, right);
        bars.push([q.x + bar[0] * h, q.x + bar[1] * h]);
      }
    }
    return { open: joined(open), bars };
  }

  draw(x: CanvasRenderingContext2D, paint: WordPaint, bars: readonly Span[], y: number): void {
    const alpha = this.fading ? this.fading / FADE : 1;
    for (const q of this.letters) this.waiting(x, q, paint, alpha);
    x.save();
    x.lineCap = "round";
    x.lineJoin = "miter";
    x.miterLimit = 6;
    if (paint.glow) {
      x.shadowColor = rgba(paint.glow, 0.75 * alpha);
      x.shadowBlur = 16 * paint.dpr;
    }
    x.strokeStyle = rgba(paint.letter, alpha);
    for (const q of this.letters) if (q.up >= NONE) this.letter(x, q, paint.line(q.x));
    x.lineCap = "butt";
    x.lineWidth = strokeOf(this.height);
    for (const [from, to] of bars) {
      x.beginPath();
      for (let i = 0; i <= 10; i++) {
        const at = from + ((to - from) * i) / 10;
        if (i) x.lineTo(at, paint.line(at));
        else x.moveTo(at, paint.line(at));
      }
      x.stroke();
    }
    x.restore();
    if (this.caret) this.drawCaret(x, paint.yours, y);
  }

  /** Its dashes, until the letter itself stands there. */
  private waiting(x: CanvasRenderingContext2D, q: Standing, paint: WordPaint, alpha: number): void {
    const seen = q.faint * (1 - Math.min(1, q.up)) * alpha;
    if (seen < NONE) return;
    const h = this.height;
    x.save();
    x.lineCap = "butt";
    x.lineJoin = "round";
    x.strokeStyle = rgba(paint.letter, DIM * seen);
    x.translate(q.x, paint.line(q.x));
    x.scale(h, h);
    x.lineWidth = (strokeOf(h) * THIN) / h;
    drawFaint(x, q);
    x.restore();
  }

  /** A letter unfolds from the line, up and down at once: it is whole from the start, and more of it shows. */
  private letter(x: CanvasRenderingContext2D, q: Standing, y: number): void {
    const h = this.height;
    const reach = reachOf(q);
    // room for its own light, once it is nearly upright
    const air = 170 * Math.max(0, q.up - 0.8);
    const up = h * reach.up * q.up + air;
    const down = h * reach.down * q.up + air;
    const half = Math.max(h, q.width * h * 0.5 + air);
    x.save();
    x.beginPath();
    x.rect(q.x - half, y - up, half * 2, up + down);
    x.clip();
    x.translate(q.x, y);
    x.scale(h, h);
    x.lineWidth = strokeOf(h) / h;
    drawGlyph(x, q);
    x.restore();
  }

  private drawCaret(x: CanvasRenderingContext2D, colour: Rgb255, y: number): void {
    const at = this.caretX + this.height * (this.leftwards ? -CARET : CARET);
    const beat = this.calm ? 1 : (0.5 + 0.5 * Math.cos(this.t * 5)) ** 0.6;
    x.beginPath();
    x.moveTo(at, y - this.height * 0.5);
    x.lineTo(at, y + this.height * 0.5);
    x.lineWidth = strokeOf(this.height) * 0.8;
    x.lineCap = "round";
    x.strokeStyle = rgba(colour, 0.35 + 0.55 * beat);
    x.stroke();
  }
}

interface Laid {
  spots: { x: number; width: number }[];
  height: number;
  from: number;
  to: number;
}

/** Where the letters of a word stand, from the middle of the window. */
export function layout(word: readonly Glyph[], how: WordHow, room: number): Laid {
  const widths = word.map((g) => widthOf(g.c));
  const total = widths.reduce((a, w) => a + w, 0) + AIR * Math.max(0, word.length - 1);
  const height = Math.min(how.h ?? HEIGHT, (room * (how.fit ?? FIT)) / Math.max(total, 0.1));
  const from = room / 2 - (total * height) / 2;
  let at = from;
  const spots = widths.map((width) => {
    const x = at + (width * height) / 2;
    at += (width + AIR) * height;
    return { x, width };
  });
  return word.length ? { spots, height, from, to: at - AIR * height } : { spots, height, from: room / 2, to: room / 2 };
}

/** Openings that touch are one. */
export function joined(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 0.5) last[1] = Math.max(last[1], s[1]);
    else out.push([...s]);
  }
  return out;
}
