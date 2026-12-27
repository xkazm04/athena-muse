// Numbers that ease to a goal like a spring that never overshoots (ADR 0113). A goal may change at any
// moment, also while the number is still on its way: it keeps the speed it has, so nothing ever jerks.

export interface Spring {
  at: number;
  goal: number;
  /** How fast it is moving right now, per second. */
  v: number;
  /** How quick it is: it is there after about 5 / speed seconds. */
  speed: number;
}

export const spring = (at: number, speed: number): Spring => ({ at, goal: at, v: 0, speed });

/** A step longer than this share of the spring's own time is cut, or it would shoot past its goal. */
const LONGEST = 0.35;

export function move(s: Spring, dt: number): void {
  const steps = Math.max(1, Math.ceil((dt * s.speed) / LONGEST));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += ((s.goal - s.at) * s.speed * s.speed - 2 * s.speed * s.v) * h;
    s.at += s.v * h;
  }
}

export function put(s: Spring, at: number): void {
  s.at = s.goal = at;
  s.v = 0;
}

/** Eases one way without a memory of its speed: `rate` is the share it covers per second, near enough. */
export const ease = (rate: number, dt: number): number => Math.min(1, dt * rate);

export const clamp = (v: number, low = 0, high = 1): number => (v < low ? low : v > high ? high : v);

/** From 0 at `a` to 1 at `b`, slow at both ends. */
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** A set of springs by name, with the speed each has when nobody asks for another. */
export class Springs<K extends string> {
  private readonly all: Record<K, Spring>;
  private readonly own: Record<K, number>;
  private readonly at = {} as Record<K, number>;

  constructor(start: Record<K, readonly [at: number, speed: number]>) {
    const entries = Object.entries(start) as [K, readonly [number, number]][];
    this.all = Object.fromEntries(entries.map(([k, [at, speed]]) => [k, spring(at, speed)])) as Record<K, Spring>;
    this.own = Object.fromEntries(entries.map(([k, [, speed]]) => [k, speed])) as Record<K, number>;
  }

  to(goals: Partial<Record<K, number>>, speed?: number): void {
    for (const [k, goal] of given(goals)) {
      const s = this.all[k];
      s.goal = goal;
      s.speed = speed ?? this.own[k];
    }
  }

  jump(goals: Partial<Record<K, number>>): void {
    for (const [k, goal] of given(goals)) put(this.all[k], goal);
  }

  now(k: K): number {
    return this.all[k].at;
  }

  goal(k: K): number {
    return this.all[k].goal;
  }

  /** Where everything is right now. The same object each time: read it, do not keep it. */
  values(): Readonly<Record<K, number>> {
    for (const k in this.all) this.at[k] = this.all[k].at;
    return this.at;
  }

  move(dt: number): void {
    for (const k in this.all) move(this.all[k], dt);
  }

  /** Nothing moves any more, nearer than `near` to where it should be. */
  resting(near = 0.0005): boolean {
    for (const k in this.all) {
      const s = this.all[k];
      if (Math.abs(s.goal - s.at) > near || Math.abs(s.v) > near * 4) return false;
    }
    return true;
  }
}

/** The goals that are really there: a key that was passed on as undefined asks for nothing. */
function given<K extends string>(goals: Partial<Record<K, number>>): [K, number][] {
  return (Object.entries(goals) as [K, number | undefined][]).filter((e): e is [K, number] => e[1] !== undefined);
}
