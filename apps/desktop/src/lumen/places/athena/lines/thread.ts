// The one line, drawn along any way over the window (ADR 0228), in the hand of the line she stands on
// (meeting/stage/line.ts): a thin bright middle and a soft light around it, hers on her side and the person's on theirs. It
// writes itself once, trembles where the hand crosses it, and a light runs along what is meant.

import { Drawn, ink, mix, type Rgb } from "./drawn";
import { nearest, type Run, STEP, type Way } from "./way";

/** Seconds for the whole line to be written. */
const WRITES = 1.15;
/** How fast a part becomes bright or steps back. */
const LIGHTS = 9;
/** Points between two that swing, the pull between those, and how soon they are still. */
const EVERY = 4;
const PULL = 2600;
const DRAG = 7;
const HOME = 60;
const SWINGS = 9;
/** Px: nearer than this the hand touches the line. */
const TOUCH = 9;
/** A light that runs: px a second, and how long its tail is. */
const RUNS = 3200;
const TAIL = 190;
/** Around the middle: how wide a stroke, and how much of it is seen. */
const SHINE: readonly (readonly [number, number])[] = [[20, 0.016], [14.5, 0.024], [10, 0.036], [6.5, 0.06], [3.8, 0.11]];
/** What is meant is brighter by a second line over the first, which comes and goes over so many px at its ends. */
const SOFT = 26;

export interface Mark {
  /** The point of the way it stands on. */
  i: number;
  part: number;
  /** How large it is, in px. */
  r: number;
}

interface Light {
  at: number;
  to: number;
}

export class Thread extends Drawn {
  private way: Way | null = null;
  private marks: readonly Mark[] = [];
  private near = -1;
  private lit = [0, 0, 0, 0];
  private back = 0;
  /** How much of it is written. */
  private done = 0;
  private u = new Float32Array(0);
  private v = new Float32Array(0);
  private held: number[] = [];
  private lights: Light[] = [];
  private hand: readonly [number, number] | null = null;

  lie(way: Way, marks: readonly Mark[] = []): void {
    this.way = way;
    this.marks = marks;
    const n = Math.ceil(way.n / EVERY) + 1;
    if (this.u.length !== n) [this.u, this.v] = [new Float32Array(n), new Float32Array(n)];
    // where a strand begins and ends it is held
    this.held = way.strands.flatMap((s) => [Math.floor(s.from / EVERY), Math.ceil(s.to / EVERY)]);
    this.lights = [];
    if (this.calm) this.done = 1;
    this.ask();
  }

  /** The part that is pointed at; -1 for none. */
  point(part: number): void {
    if (part === this.near) return;
    this.near = part;
    const run = this.way?.runs.find((r) => r.part === part);
    if (run && !this.calm && this.done >= 1) {
      this.lights = [{ at: run.from, to: run.to }];
    }
    this.ask();
  }

  touch(x: number, y: number): void {
    const [way, was] = [this.way, this.hand];
    this.hand = [x, y];
    if (!way || !was || this.calm || this.done < 1) return;
    const { i, far } = nearest(way, x, y);
    if (far > TOUCH) return;
    const [nx, ny] = this.across(way, i);
    const push = Math.max(-26, Math.min(26, (x - was[0]) * nx + (y - was[1]) * ny));
    if (Math.abs(push) < 0.6) return;
    const at = i / EVERY;
    for (let k = Math.max(1, Math.floor(at) - 6); k < Math.min(this.v.length - 1, at + 7); k++) this.v[k]! += push * 16 * Math.exp(-((k - at) ** 2) / 7);
    this.ask();
  }

  private across(way: Way, i: number): readonly [number, number] {
    const [a, b] = [Math.max(0, i - 1), Math.min(way.n - 1, i + 1)];
    const [dx, dy] = [way.x[b]! - way.x[a]!, way.y[b]! - way.y[a]!];
    const far = Math.hypot(dx, dy) || 1;
    return [-dy / far, dx / far];
  }

  protected move(dt: number): boolean {
    let more = false;
    if (this.calm) this.done = 1;
    if (this.done < 1) {
      this.done = Math.min(1, this.done + dt / WRITES);
      more = true;
    }
    const ease = this.calm ? 1 : Math.min(1, dt * LIGHTS);
    const to = (v: number, goal: number) => {
      if (Math.abs(goal - v) < 0.004) return goal;
      more = true;
      return v + (goal - v) * ease;
    };
    this.lit = this.lit.map((v, k) => to(v, k === this.near ? 1 : 0));
    this.back = to(this.back, this.near >= 0 ? 1 : 0);
    for (const l of this.lights) l.at += (RUNS * dt) / STEP;
    this.lights = this.lights.filter((l) => l.at - TAIL / STEP < l.to);
    more ||= this.lights.length > 0;
    return this.swing(dt) || more;
  }

  private swing(dt: number): boolean {
    const { u, v } = this;
    let most = 0;
    const steps = Math.ceil(dt / 0.006);
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      for (let i = 1; i < u.length - 1; i++) v[i]! += ((u[i - 1]! - 2 * u[i]! + u[i + 1]!) * PULL - v[i]! * DRAG - u[i]! * HOME) * h;
      for (const i of this.held) v[i] = 0;
      for (let i = 1; i < u.length - 1; i++) {
        u[i] = Math.max(-SWINGS, Math.min(SWINGS, u[i]! + v[i]! * h));
        most = Math.max(most, Math.abs(u[i]!) + Math.abs(v[i]!) * 0.02);
      }
    }
    if (most > 0.06) return true;
    if (most) {
      u.fill(0);
      v.fill(0);
    }
    return false;
  }

  private xy(way: Way, i: number): readonly [number, number] {
    const k = i / EVERY;
    const a = Math.floor(k);
    const off = this.u[a]! + (this.u[a + 1]! - this.u[a]!) * (k - a);
    if (!off) return [way.x[i]!, way.y[i]!];
    const [nx, ny] = this.across(way, i);
    return [way.x[i]! + nx * off, way.y[i]! + ny * off];
  }

  private trace(c: CanvasRenderingContext2D, way: Way, from: number, to: number): void {
    c.beginPath();
    c.moveTo(...this.xy(way, from));
    for (let i = from + 1; i <= to; i++) c.lineTo(...this.xy(way, i));
  }

  /** What a stretch is stroked with: its own colours from left to right, and nothing where the line ends. */
  private stroke(c: CanvasRenderingContext2D, way: Way, { from, to }: Run, alpha: number, bright: number): CanvasGradient {
    const g = c.createLinearGradient(0, 0, this.w, 0);
    const N = 40;
    const tints = this.tintsOf(way, from, to, N);
    // it comes from beyond the window, and goes there
    const [comes, goes] = [way.x[from]! < 2, way.x[to]! > this.w - STEP];
    for (let k = 0; k <= N; k++) {
      const end = Math.min(1, 0.03 + Math.min(comes ? k / N : 1, goes ? 1 - k / N : 1) * 9);
      g.addColorStop(k / N, ink(this.own(tints[k]!, bright), alpha * end));
    }
    return g;
  }
  /** The same for the second line over what is meant: it begins and ends softly. */
  private over(c: CanvasRenderingContext2D, way: Way, { from, to }: Run, alpha: number, bright: number): CanvasGradient {
    const [a, b] = [way.x[from]!, way.x[to]!];
    const g = c.createLinearGradient(a, 0, b, 0);
    const soft = Math.min(0.2, SOFT / Math.max(1, b - a));
    const goes = b > this.w - STEP ? 0.12 : soft;
    const tint = (u: number) => way.tint[from]! + (way.tint[to]! - way.tint[from]!) * u;
    for (const [u, much] of [[0, 0], [soft, 1], [0.5, 1], [1 - goes, 1], [1, 0]] as const) g.addColorStop(u, ink(this.own(tint(u), bright), alpha * much));
    return g;
  }
  private own(tint: number, bright: number): Rgb {
    const { cool, hot, you } = this.inks;
    return mix(mix(cool, hot, bright), mix(you, hot, bright * 0.3), tint);
  }
  private tintsOf(way: Way, from: number, to: number, n: number): number[] {
    const [sum, times]: [number[], number[]] = [Array(n + 1).fill(0), Array(n + 1).fill(0)];
    for (let i = from; i <= to; i += 3) {
      const k = Math.max(0, Math.min(n, Math.round((way.x[i]! / this.w) * n)));
      sum[k]! += way.tint[i]!;
      times[k]!++;
    }
    let last = way.tint[from]!;
    return sum.map((s, k) => (times[k] ? (last = s / times[k]!) : last));
  }

  protected paint(c: CanvasRenderingContext2D): void {
    const way = this.way;
    if (!way) return;
    // quick at first, and slower where it ends
    const ease = 1 - (1 - this.done) ** 1.8;
    const reaches = (i: number) => {
      const s = way.strands.find((x) => i >= x.from && i <= x.to)!;
      return s.from + Math.round(ease * (s.to - s.from));
    };
    c.lineCap = "butt";
    c.lineJoin = "round";
    const { paper } = this.inks;
    for (const run of way.runs) {
      const to = Math.min(run.to, reaches(run.from + 1));
      if (to <= run.from) continue;
      const lit = run.part < 0 ? 0 : this.lit[run.part]!;
      const seen = 1 - 0.55 * this.back;
      this.trace(c, way, run.from, to);
      if (!paper)
        for (const [wide, much] of SHINE) {
          c.lineWidth = wide;
          c.strokeStyle = this.stroke(c, way, run, much * seen, 0);
          c.stroke();
        }
      c.lineWidth = 1.6;
      c.strokeStyle = this.stroke(c, way, run, 0.94 * seen, 0.75);
      c.stroke();
      if (!lit) continue;
      if (!paper)
        for (const [wide, much] of SHINE) {
          c.lineWidth = wide * 1.35;
          c.strokeStyle = this.over(c, way, run, much * 1.7 * lit, 0);
          c.stroke();
        }
      c.lineWidth = 2.4;
      c.strokeStyle = this.over(c, way, run, lit, 1);
      c.stroke();
    }
    c.lineCap = "round";
    for (const l of this.lights) this.running(c, way, l);
    if (this.done < 1) for (const s of way.strands) this.tip(c, way, reaches(s.from + 1));
    for (const m of this.marks) if (m.i <= reaches(m.i)) this.mark(c, way, m);
  }

  private running(c: CanvasRenderingContext2D, way: Way, { at, to }: Light): void {
    const long = TAIL / STEP;
    const PARTS = 7;
    for (let k = 0; k < PARTS; k++) {
      const from = Math.max(0, Math.round(at - (long * (PARTS - k)) / PARTS));
      const end = Math.min(to, Math.round(at - (long * (PARTS - k - 1)) / PARTS));
      if (end <= from) continue;
      this.trace(c, way, from, end);
      c.lineWidth = 3;
      c.strokeStyle = ink(way.tint[from]! > 0.5 ? mix(this.inks.you, this.inks.hot, 0.5) : this.inks.hot, ((k + 1) / PARTS) ** 1.5);
      c.stroke();
    }
  }

  /** The point of the pen. */
  private tip(c: CanvasRenderingContext2D, way: Way, i: number): void {
    const own = way.tint[i]! > 0.5 ? this.inks.you : this.inks.hot;
    for (const [r, a] of this.inks.paper ? [[2.4, 1] as const] : ([[12, 0.12], [6, 0.3], [2.6, 1]] as const)) {
      c.beginPath();
      c.arc(way.x[i]!, way.y[i]!, r, 0, 7);
      c.fillStyle = ink(own, a);
      c.fill();
    }
  }

  private mark(c: CanvasRenderingContext2D, way: Way, { i, part, r }: Mark): void {
    const [x, y] = this.xy(way, i);
    const lit = this.lit[part]!;
    const own = way.tint[i]! > 0.5 ? this.inks.you : mix(this.inks.cool, this.inks.hot, 0.35 + 0.65 * lit);
    const seen = 1 - 0.55 * this.back * (1 - lit);
    if (!this.inks.paper) {
      c.beginPath();
      c.arc(x, y, r * (1.75 + 0.6 * lit), 0, 7);
      c.fillStyle = ink(own, (0.13 + 0.14 * lit) * seen);
      c.fill();
    }
    c.beginPath();
    c.arc(x, y, r * (1 + 0.15 * lit), 0, 7);
    c.fillStyle = ink(own, seen);
    c.fill();
  }
}
