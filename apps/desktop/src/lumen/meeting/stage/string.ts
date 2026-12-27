// The string under everything (ADR 0113): points with tension between them, and two ends that never move.
// A touch strikes it. The pointer catches on it for a moment and then slips off, which plucks it. It bends
// over whatever hangs under it. It knows nothing of colours, letters or voices, so it can be tried without a
// canvas.

/** Points along the string. */
export const POINTS = 220;
const LAST = POINTS - 1;

const TENSION = 18720;
const DRAG = 2.4;
/** Pulls every point back home, however far away the ends are. */
const HOME = 26;
/** Seconds. The wave is only stable in steps under 7 ms, so a slow picture takes more of them. */
const STEP = 0.0045;

/** Px over or under the line at which the pointer slips off, and with the button down. */
const SLIP = 30;
const PULL = 64;
/** Px: nearer than this the pointer touches the line without having crossed it. */
const TOUCH = 7;
/** Px along the line: a pointer that jumped further did not cross it, it came back somewhere else. */
const LEAP = 260;

interface Bump {
  id: string;
  x: number;
  width: number;
  height: number;
  goal: number;
}

export class TautString {
  /** How far each point is from home, in px, down is more. */
  readonly offset = new Float32Array(POINTS);
  private readonly speed = new Float32Array(POINTS);
  private bumps: Bump[] = [];
  private caught: { x: number; pull: number } | null = null;
  private last: { x: number; d: number } | null = null;
  private width = 1;
  private height = 1;

  constructor(private readonly onpluck: (share: number, strength: number) => void) {}

  size(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  /** The point of the string under `x`, with its fraction. */
  indexAt(x: number): number {
    return (x / this.width) * LAST;
  }
  xOf(i: number): number {
    return (i / LAST) * this.width;
  }

  /** Strikes it. `spread` is in points of the string: small is a finger, large is a whole hand. */
  hit(x: number, strength = 14, spread = 10): void {
    const c = this.indexAt(x);
    for (let i = 1; i < LAST; i++) this.speed[i]! += strength * 60 * Math.exp(-((i - c) ** 2) / (2 * spread));
  }

  /** It bends over whatever hangs under it, `width` px to each side. Height 0 lets go. */
  bump(id: string, x: number, width: number, height: number): void {
    const b = this.bumps.find((one) => one.id === id);
    if (b) {
      // letting go keeps the place: it sinks where it stood
      if (height) Object.assign(b, { x, width });
      b.goal = height;
    } else if (height) this.bumps.push({ id, x, width, height: 0, goal: height });
  }

  flat(): void {
    for (const b of this.bumps) b.goal = 0;
  }

  /** The pointer, `d` px under the line. */
  pointer(x: number, d: number, down: boolean): void {
    const was = this.last;
    if (was && !this.caught) {
      const crossed = was.d < 0 !== d < 0 || (Math.abs(d) < TOUCH && Math.abs(was.d) >= TOUCH);
      if (crossed && Math.abs(x - was.x) < LEAP) this.caught = { x, pull: d };
    }
    if (this.caught) {
      this.caught = { x, pull: d };
      if (Math.abs(d) > (down ? PULL : SLIP)) {
        this.caught = null;
        this.onpluck(x / this.width, Math.min(1, Math.abs(d) / 34));
      }
    }
    this.last = { x, d };
  }

  leave(): void {
    this.caught = null;
    this.last = null;
  }

  move(dt: number): void {
    const steps = Math.max(4, Math.ceil(dt / STEP));
    for (let i = 0; i < steps; i++) this.step(dt / steps);
    // a blow no string would survive: it is put back rather than drawn as noise
    if (!this.offset.every((u) => Math.abs(u) < 4 * this.height)) {
      this.offset.fill(0);
      this.speed.fill(0);
    }
    for (const b of this.bumps) b.height += (b.goal - b.height) * Math.min(1, dt * 11);
    this.bumps = this.bumps.filter((b) => b.goal !== 0 || Math.abs(b.height) > 0.05);
  }

  private step(h: number): void {
    const { offset: u, speed: v } = this;
    for (let i = 1; i < LAST; i++) v[i]! += ((u[i - 1]! - 2 * u[i]! + u[i + 1]!) * TENSION - v[i]! * DRAG - u[i]! * HOME) * h;
    for (let i = 1; i < LAST; i++) u[i]! += v[i]! * h;
    if (this.caught) this.hang(this.caught, h);
  }

  /** While the pointer holds it, it hangs as a string does: two straight halves, softened. */
  private hang(at: { x: number; pull: number }, h: number): void {
    const { offset: u, speed: v } = this;
    const a = Math.max(1, Math.min(LAST - 1, Math.floor(this.indexAt(at.x))));
    const pull = 1 - 0.7 ** (h / 0.0033);
    const still = 0.8 ** (h / 0.0033);
    for (let i = 1; i < LAST; i++) {
      const along = i <= a ? i / a : (LAST - i) / (LAST - a);
      u[i]! += (at.pull * along - u[i]!) * pull * Math.exp(-((i - a) ** 2) / 5000);
      v[i]! *= still;
    }
  }

  /** How far the string is from home at one of its points, with what hangs under it. */
  at(i: number): number {
    let up = 0;
    for (const b of this.bumps) up += b.height * Math.exp(-3 * ((this.xOf(i) - b.x) / b.width) ** 2);
    return this.offset[i]! + up;
  }

  /** Nothing moves and nobody holds it: there is nothing new to draw. */
  get resting(): boolean {
    if (this.caught) return false;
    if (!this.bumps.every((b) => Math.abs(b.goal - b.height) < 0.02)) return false;
    return this.offset.every((u) => Math.abs(u) < 0.03);
  }
}
