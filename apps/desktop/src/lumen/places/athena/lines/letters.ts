// The four words that are written in the line (ADR 0228): the letters of the first meeting (meeting/stage/letters.ts), whose
// crossbars are the line itself. They stand low while nobody is there. Where the hand comes they rise, those beside it a
// little, and the others give way along the line; it is the taut string of the meeting, so it can be plucked too.

import { AIR, barOf, drawGlyph, type Glyph, glyphs, reachOf, whenLettersCome, widthOf } from "../../../meeting/stage/letters";
import { POINTS, TautString } from "../../../meeting/stage/string";
import { joined, type Span, strokeOf } from "../../../meeting/stage/word";
import { Drawn, ink, mix, type Rgb } from "./drawn";

export interface Written {
  part: number;
  text: string;
  /** 0 hers, 1 the person's; two where a word is of both. */
  tint: number | readonly [number, number];
}
export interface Spot {
  part: number;
  from: number;
  to: number;
}

/** Between two words, in letter heights. */
const APART = 2.1;
/** How much a word rises when it is meant, and a letter right under the hand on top of that. */
const RISES = 0.5;
const UNDER = 0.1;
/** So far to each side of the hand letters rise, in letter heights. */
const REACH = 1.5;
/** Air at each side of a letter in which the line is open. */
const OPEN = 0.16;
const STIFF = 170;
const DAMP = 20;
const SHINE: readonly (readonly [number, number])[] = [[9, 0.05], [5.5, 0.09], [3, 0.16]];

interface Letter extends Glyph {
  part: number;
  width: number;
  /** Its middle at rest. */
  rest: number;
  tint: number;
  /** 0 folded into the line, 1 upright. */
  up: number;
  v: number;
  wait: number;
  x: number;
  h: number;
}

/** Where the words stand at rest over a window so wide, and how high their letters are. */
export function layWords(words: readonly Written[], w: number, height: number, share = 0.84): { h: number; spots: Spot[]; letters: Letter[] } {
  const all = words.map((q) => ({ q, of: glyphs(q.text) }));
  const units = all.reduce((a, { of }) => a + of.reduce((b, g) => b + widthOf(g.c), 0) + AIR * (of.length - 1), 0) + APART * (all.length - 1);
  const h = Math.min(height, (w * share) / units);
  let x = (w - units * h) / 2;
  const spots: Spot[] = [];
  const letters: Letter[] = [];
  for (const { q, of } of all) {
    const from = x;
    of.forEach((g, i) => {
      const width = widthOf(g.c);
      const tint = typeof q.tint === "number" ? q.tint : q.tint[0] + ((q.tint[1] - q.tint[0]) * i) / Math.max(1, of.length - 1);
      letters.push({ ...g, part: q.part, width, rest: x + (width * h) / 2, tint, up: 0, v: 0, wait: 0.12 + letters.length * 0.022, x: 0, h });
      x += (width + AIR) * h;
    });
    x -= AIR * h;
    spots.push({ part: q.part, from, to: x });
    x += APART * h;
  }
  return { h, spots, letters };
}

export class Letters extends Drawn {
  private y = 0;
  private height = 1;
  private letters: Letter[] = [];
  private spots: Spot[] = [];
  private near = -1;
  private lit = [0, 0, 0, 0];
  private hand = { x: 0, on: 0, goal: 0 };
  private long = 0;
  private readonly string = new TautString(() => {});
  private key = "";

  write(words: readonly Written[], y: number, height: number): void {
    const key = words.map((q) => q.text).join("|");
    const had = key === this.key ? this.letters : [];
    this.key = key;
    this.y = y;
    const { h, spots, letters } = layWords(words, this.w, height);
    [this.height, this.spots] = [h, spots];
    // a window of another size writes nothing anew
    this.letters = letters.map((l, i) => (had[i] ? { ...l, up: had[i]!.up, wait: had[i]!.wait } : this.calm ? { ...l, up: 1, wait: 0 } : l));
    this.string.size(this.w, this.h);
    if (this.calm) this.long = 1;
    whenLettersCome(letters, () => this.key === key && this.write(words, y, height));
    this.lay();
    this.ask();
  }

  point(part: number): void {
    if (part === this.near) return;
    this.near = part;
    const spot = this.spots.find((s) => s.part === part);
    if (spot && !this.calm && this.long >= 1) this.string.hit((spot.from + spot.to) / 2, -2.2, 60);
    if (part < 0) this.hand.goal = 0;
    this.ask();
  }

  touch(x: number, y: number): void {
    if (this.calm) return;
    this.string.pointer(x, y - this.y, false);
    this.hand.x = this.hand.on < 0.05 ? x : this.hand.x + (x - this.hand.x) * 0.6;
    this.hand.goal = this.near >= 0 ? 1 : 0;
    if (this.near >= 0 || !this.string.resting) this.ask();
  }

  /** Each letter as high as it is meant, and side by side again. What one word takes the others give, so they stand between
   *  the same two ends whatever is pointed at. */
  private lay(): void {
    const { hand, height: h, letters } = this;
    const soft = (x: number) => Math.exp(-(((x - hand.x) / (REACH * h)) ** 2));
    const lit = (l: Letter) => this.lit[l.part]!;
    const wide = (l: Letter, i: number) => l.width + (i === 0 ? 0 : letters[i - 1]!.part === l.part ? AIR : 0);
    let [all, meant, other] = [0, 0, 0];
    letters.forEach((l, i) => {
      const own = wide(l, i) * h;
      const apart = i > 0 && letters[i - 1]!.part !== l.part ? APART * h : 0;
      l.h = h * (1 + RISES * lit(l) + UNDER * lit(l) * hand.on * soft(l.rest));
      all += own + apart;
      meant += (own * l.h * lit(l)) / h;
      other += own * (1 - lit(l)) + apart;
    });
    const gives = other ? Math.min(1, (all - meant) / other) : 1;
    let x = this.w / 2 - all / 2;
    letters.forEach((l, i) => {
      l.h *= lit(l) + gives * (1 - lit(l));
      if (i) x += letters[i - 1]!.part === l.part ? AIR * l.h : APART * h * gives;
      l.x = x + (l.width * l.h) / 2;
      x += l.width * l.h;
    });
  }

  protected move(dt: number): boolean {
    let more = false;
    const to = (v: number, goal: number, speed: number) => {
      if (Math.abs(goal - v) < 0.003) return goal;
      more = true;
      return v + (goal - v) * (this.calm ? 1 : Math.min(1, dt * speed));
    };
    if (this.long < 1) {
      this.long = Math.min(1, this.long + dt / 0.8);
      more = true;
    }
    this.lit = this.lit.map((v, k) => to(v, k === this.near ? 1 : 0, 11));
    this.hand.on = to(this.hand.on, this.hand.goal, 12);
    for (const l of this.letters) {
      if (l.wait > 0) {
        l.wait -= dt;
        more = true;
        continue;
      }
      if (Math.abs(1 - l.up) < 0.002 && Math.abs(l.v) < 0.02) {
        l.up = 1;
        continue;
      }
      l.v += ((1 - l.up) * STIFF - DAMP * l.v) * dt;
      l.up = Math.max(0, Math.min(1.03, l.up + l.v * dt));
      more = true;
    }
    this.string.move(dt);
    this.lay();
    return more || !this.string.resting;
  }

  private at(x: number): number {
    const k = Math.max(0, Math.min(POINTS - 1.001, this.string.indexAt(x)));
    const a = Math.floor(k);
    return this.y + this.string.at(a) + (this.string.at(a + 1) - this.string.at(a)) * (k - a);
  }

  private own(tint: number, bright: number): Rgb {
    const { cool, hot, you } = this.inks;
    return mix(mix(cool, hot, bright), mix(you, hot, bright * 0.25), tint);
  }

  protected paint(c: CanvasRenderingContext2D): void {
    const { letters, w } = this;
    const open: Span[] = [];
    const bars: { span: Span; l: Letter }[] = [];
    for (const l of letters) {
      if (l.up < 0.01) continue;
      const bar = barOf(l.c);
      const part = (from: number, to: number) => {
        const half = ((to - from) / 2) * Math.min(1, l.up * 1.15);
        if (half > 0.2) open.push([(from + to) / 2 - half, (from + to) / 2 + half]);
      };
      const [left, right] = [l.x - (l.width / 2 + OPEN) * l.h, l.x + (l.width / 2 + OPEN) * l.h];
      if (!bar) part(left, right);
      else {
        part(left, l.x + bar[0] * l.h);
        part(l.x + bar[1] * l.h, right);
        bars.push({ span: [l.x + bar[0] * l.h, l.x + bar[1] * l.h], l });
      }
    }
    // the line itself, from its middle outwards, open where a letter stands
    const g = (alpha: number, bright: number) => {
      const all = c.createLinearGradient(0, 0, w, 0);
      const seen = [[0, 0.02], [0.08, 0.6], [0.2, 1], [0.8, 1], [0.92, 0.6], [1, 0.02]] as const;
      const [hers, theirs] = this.turns();
      for (const [at, a] of seen) all.addColorStop(at, ink(this.own(at < (hers + theirs) / 2 === hers < theirs ? 0 : 1, bright), alpha * a));
      all.addColorStop(Math.min(hers, theirs), ink(this.own(hers < theirs ? 0 : 1, bright), alpha));
      all.addColorStop(Math.max(hers, theirs), ink(this.own(hers < theirs ? 1 : 0, bright), alpha));
      return all;
    };
    const ease = 1 - (1 - this.long) ** 3;
    const [from, to] = [w / 2 - (w / 2) * ease, w / 2 + (w / 2) * ease];
    c.beginPath();
    let x = from;
    for (const [a, b] of [...joined(open), [to, to] as Span]) {
      if (a > x) this.along(c, x, Math.min(a, to));
      x = Math.max(x, b);
    }
    c.lineCap = "round";
    c.lineJoin = "round";
    if (!this.inks.paper)
      for (const [wide, much] of SHINE) {
        c.lineWidth = wide * 1.6;
        c.strokeStyle = g(much, 0);
        c.stroke();
      }
    c.lineWidth = 1.6;
    c.strokeStyle = g(0.92, 0.75);
    c.stroke();
    for (const l of letters) if (l.up >= 0.01) this.letter(c, l);
    for (const { span, l } of bars) {
      c.beginPath();
      this.along(c, span[0], span[1]);
      c.lineCap = "butt";
      c.lineWidth = strokeOf(l.h);
      c.strokeStyle = ink(this.own(l.tint, 0.8), this.seen(l));
      c.stroke();
    }
  }

  /** Where along the window the line turns from her colour to the person's: between the words of the one and the other. */
  private turns(): readonly [hers: number, theirs: number] {
    const last = this.letters.findIndex((l, i) => i > 0 && l.tint > 0.5 !== this.letters[i - 1]!.tint > 0.5);
    if (last < 0) return [0.45, 0.55];
    const [a, b] = [this.letters[last - 1]!, this.letters[last]!];
    const [l, r] = [(a.x + a.h) / this.w, (b.x - b.h) / this.w].map((v) => Math.max(0.01, Math.min(0.99, v))) as [number, number];
    return a.tint > 0.5 ? [Math.max(l, r), Math.min(l, r)] : [Math.min(l, r), Math.max(l, r)];
  }

  private seen(l: Letter): number {
    const some = Math.max(...this.lit);
    return 1 - 0.5 * some * (1 - this.lit[l.part]!);
  }

  private along(c: CanvasRenderingContext2D, from: number, to: number): void {
    c.moveTo(from, this.at(from));
    for (let x = from + 6; x < to; x += 6) c.lineTo(x, this.at(x));
    c.lineTo(to, this.at(to));
  }

  private letter(c: CanvasRenderingContext2D, l: Letter): void {
    const { up, h } = l;
    const reach = reachOf(l);
    const air = 60 * Math.max(0, up - 0.6);
    const half = Math.max(h, l.width * h * 0.5 + 20);
    const y = this.at(l.x);
    const seen = this.seen(l);
    c.save();
    c.beginPath();
    c.rect(l.x - half, y - h * reach.up * up - air, half * 2, h * (reach.up + reach.down) * up + air * 2);
    c.clip();
    c.translate(l.x, y);
    c.scale(h, h);
    c.lineCap = "round";
    c.lineJoin = "miter";
    c.miterLimit = 6;
    if (!this.inks.paper)
      for (const [wide, much] of SHINE) {
        c.lineWidth = (strokeOf(h) * wide) / 2 / h;
        c.strokeStyle = ink(this.own(l.tint, 0), much * seen * 1.2);
        if (l.c.length === 1) drawGlyph(c, l);
      }
    c.lineWidth = strokeOf(h) / h;
    c.strokeStyle = ink(this.own(l.tint, 0.8), seen);
    drawGlyph(c, l);
    c.restore();
  }
}
