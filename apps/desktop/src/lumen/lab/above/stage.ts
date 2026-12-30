// What moves the round tree: the eye, the light that runs out, a tree that grows, names that come and go. All of it is in one
// picture asked for only while something moves, and React hears of it only when something is there or gone. What lies over the
// tree and goes with it (a note, a tip, the names round the ring) is told by `watch`.

import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import type { Colors } from "./colors";
import { labelsOf, NAMES_FROM, rimLabels, type Label, type LabelAsk } from "./labels";
import { eyeAt, noteAt, standFor, zoomAt, type Light } from "./light";
import { beamsOf, heldBy, paintHere, paintLabels, paintLight, paintMarks, paintStem, paintTies, paintTree, paintWay, toneOf, wipe, type Beams, type Box, type Held, type Tied } from "./paint";
import { branchesOf, gridOf, growing, nearestTo, planOf, type Branch, type Grid, type Plan } from "./plan";
import { ALL, eyeOn, flight, held, nearer, underOf, type Eye, type Frame, type Point, type Ring } from "./round";

export interface Model {
  ring: Ring;
  hues: Readonly<Record<string, number>>;
  colors: Colors | null;
  frame: Frame;
  size: { w: number; h: number };
  insets: Insets;
  light: Light | null;
  focus: string | null;
  next: string | null;
  seen: ReadonlySet<string>;
  /** Lit, each in its own colour. */
  lit: ReadonlyMap<string, string>;
  at: string | null;
  /** Where words stand over the tree, and px they take at the left or the right while one is read. */
  keep: readonly Box[];
  words: { left: number; right: number };
  /** The names round the ring, where they stand while all of it is seen. */
  round: readonly Box[];
  /** What is said of the place one reads takes this much. */
  note: { w: number; h: number };
  letters: number;
  whole: (whose: string, name: string) => string;
}

const GROWS = 800;
/** The light from where it begins to the furthest it touches. */
const RUNS = 1500;
/** A name comes and goes in this time. */
const FADES = 150;
/** The wheel's steps are drawn together into one movement: a third of what is left, each picture. */
const DRAWS = 52;
/** Px round a place in which the pointer means it. */
const REACH = 16;
/** From here on one is near, and all of the tree is shown small. */
export const NEAR = 1.2;

const eased = (u: number) => 1 - (1 - u) ** 3;
const both = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

export class Stage {
  eye: Eye = ALL;
  over: string | null = null;
  /** A hand with keys goes over the tree: where the arrows go on from is shown. */
  keys: string | null = null;
  model: Model | null = null;
  /** What a place is tied to, asked when it is pointed at. */
  tied: (id: string) => readonly Tied[] = () => [];
  onOver: (id: string | null) => void = () => undefined;
  onNear: (near: boolean) => void = () => undefined;

  private ties: readonly Tied[] = [];
  private drawn = false;
  private below: CanvasRenderingContext2D | null = null;
  private above: CanvasRenderingContext2D | null = null;
  private plan: Plan | null = null;
  private grid: Grid | null = null;
  private tree: Branch[] | null = null;
  private beams: Beams | null = null;
  private ratio = 1;
  private raf = 0;
  private last = 0;
  private dirty = { below: true, above: true, moved: true };
  private goal: Eye | null = null;
  private fly: { to: Eye; at: (s: number) => Eye; from: number; ms: number; ease: (u: number) => number; named: boolean } | null = null;
  private grow: { step: (s: number) => void; from: number; was: Frame; ring: boolean } | null = null;
  private run: { from: number; reach: number } | null = null;
  private came = Infinity;
  private near = false;
  private frame: Frame = { cx: 0, cy: 0, r: 40 };
  private readonly watchers = new Set<() => void>();
  private readonly names = new Map<string, { label: Label; alpha: number; on: boolean }>();
  private laid: { eye: Eye; stale: boolean } = { eye: ALL, stale: true };
  private readonly widths = new Map<string, number>();
  private face = "";

  // ---------- what is given ----------
  mount(below: HTMLCanvasElement | null, above: HTMLCanvasElement | null): void {
    this.below = below?.getContext?.("2d") ?? null;
    this.above = above?.getContext?.("2d") ?? null;
    this.touch();
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  set(next: Model): void {
    const had = this.model;
    this.model = next;
    const other = (...keys: (keyof Model)[]) => !had || keys.some((k) => had[k] !== next[k]);
    if (!had || had.ring !== next.ring) {
      this.plan = planOf(next.ring);
      this.grid = gridOf(this.plan);
      this.tree = this.beams = null;
      if (this.over && !next.ring.seats.has(this.over)) this.point(null);
      this.grow = had && this.drawn && !motionStilled() ? { step: growing(this.plan, had.ring), from: 0, was: this.frame, ring: true } : null;
      this.grow?.step(0);
    }
    if (other("frame") && !this.grow) {
      // words came to a corner, or left it: the tree goes aside; another window is another picture at once
      if (this.drawn && had?.size === next.size && !motionStilled()) this.grow = { step: () => undefined, from: 0, was: this.frame, ring: false };
      else this.frame = next.frame;
    }
    if (other("colors", "hues", "lit") || had?.light?.marks !== next.light?.marks) this.tree = null;
    if (other("colors", "light", "focus")) this.beams = null;
    if (other("colors", "hues", "lit", "ring", "size", "frame", "light")) this.dirty.below = this.dirty.above = true;
    if (other("focus", "next", "seen", "at", "keep", "round", "letters", "note")) this.dirty.above = true;
    if (other("ring", "colors", "light", "focus", "lit", "keep", "round", "letters", "size", "frame")) this.laid.stale = true;
    if (other("ring", "size", "frame", "note", "focus")) this.dirty.moved = true;
    if (other("letters", "colors")) this.widths.clear();
    if (this.dirty.below || this.dirty.above || this.dirty.moved) this.ask();
  }
  /** Everything anew: another screen, another look. */
  touch(): void {
    this.dirty = { below: true, above: true, moved: true };
    this.ask();
  }
  /** The light runs out once for a new thing. */
  shine(reach: number): void {
    this.run = motionStilled() ? null : { from: 0, reach: reach + 1 };
    this.came = this.run ? 0 : Infinity;
    this.dirty.above = this.laid.stale = true;
    this.ask();
  }
  watch(told: () => void): () => void {
    this.watchers.add(told);
    told();
    return () => void this.watchers.delete(told);
  }

  // ---------- where things are ----------
  /** Where a place stands in the window now, seen from here or from another eye. */
  spot(id: string, eye: Eye = this.eye): Point | null {
    const [plan, i] = [this.plan, this.plan?.nth.get(id)];
    if (!plan || i === undefined) return null;
    const k = this.frame.r * eye.z;
    return { x: this.frame.cx + eye.x + plan.x[i]! * k, y: this.frame.cy + eye.y + plan.y[i]! * k };
  }
  /** The side of a place that looks away from the middle: there its note stands. */
  outwards(id: string): "left" | "right" {
    return Math.cos(this.model?.ring.seats.get(id)?.a ?? 0) < 0 ? "left" : "right";
  }
  noteBox(eye: Eye = this.eye): Box | null {
    const m = this.model;
    const p = m?.focus ? this.spot(m.focus, eye) : null;
    return m && p ? { ...noteAt(p, this.outwards(m.focus!), m.note, m), ...m.note } : null;
  }
  /** The tree as it is laid out, for a small one of it. */
  laidOut(): Plan | null {
    return this.plan;
  }
  window(): { frame: Frame; eye: Eye } {
    return { frame: this.frame, eye: this.eye };
  }
  /** Where one is, or where one is flying to. */
  aim(): Eye {
    return this.fly?.to ?? this.goal ?? this.eye;
  }
  /** What a hand at this point means: a place near it, or a name it lies on. */
  under(x: number, y: number): string | null {
    const [plan, grid] = [this.plan, this.grid];
    if (!plan || !grid) return null;
    const v = this.held();
    // what the new thing touches is meant before a neighbour that lies as near
    const marks = this.model?.light?.marks;
    const i = nearestTo(plan, grid, (x - v.x) / v.k, (y - v.y) / v.k, REACH / v.k, marks && { has: (id) => marks.has(id), by: 5 / v.k });
    if (i >= 0) return plan.ids[i]!;
    for (const { label: l, on } of this.names.values()) {
      const [lx, ly] = [v.x + l.x * v.k + l.dx, v.y + l.y * v.k + l.dy];
      if (on && Math.abs(y - ly) < l.px * 0.7 && (l.left ? x > lx - l.w && x < lx : x > lx && x < lx + l.w)) return l.id;
    }
    return null;
  }

  // ---------- going there ----------
  point(id: string | null): void {
    if (id === this.over) return;
    this.over = id;
    this.ties = id ? this.tied(id) : [];
    this.dirty.above = this.laid.stale = true;
    this.onOver(id);
    this.ask();
  }
  keyed(id: string | null): void {
    if (id === this.keys) return;
    this.keys = id;
    this.dirty.above = true;
    this.ask();
  }
  go(to: Eye, gentle = false): void {
    this.goal = null;
    if (motionStilled()) {
      this.fly = null;
      return this.see(to);
    }
    const m = this.model;
    const { at, long } = flight(this.eye, to, m?.size.w || 1000);
    if (long < 0.001) {
      this.fly = null;
      return this.see(to);
    }
    this.fly = { to, at, from: 0, ms: Math.min(780, Math.max(300, 330 + long * 150)), ease: gentle ? both : eased, named: false };
    this.laid.stale = true;
    this.ask();
  }
  /** One place: it stands a little beside the middle of the window, with room for what is said of it on its outer side. */
  to(id: string): void {
    const m = this.model;
    if (!m?.ring.seats.has(id)) return;
    const eye = eyeAt(m.ring, id, m.frame, standFor(this.outwards(id), m, m.words), zoomAt(m.ring, id, m.frame));
    if (eye) this.go(eye, this.eye.z > 1.5);
  }
  /** So near that these fill the window; none: all of it. */
  look(ids: readonly string[], most = { w: 0.66, h: 0.72 }): void {
    const m = this.model;
    if (!m) return;
    const { size, insets: i } = m;
    this.go(ids.length ? eyeOn(m.ring, ids, m.frame, { w: (size.w - i.left - i.right) * most.w, h: (size.h - i.top - i.bottom) * most.h }) : ALL);
  }
  area(id: string): void {
    if (this.model) this.look(underOf(this.model.ring, id), { w: 0.7, h: 0.8 });
  }
  /** Nearer at a point, in one go. */
  zoom(by: number, at?: Point | null): void {
    this.go(nearer(this.aim(), this.frame, at ?? { x: this.frame.cx, y: this.frame.cy }, by));
  }
  /** The wheel: every step goes on from where the last one leads. */
  wheel(by: number, at: Point): void {
    this.fly = null;
    const to = nearer(this.goal ?? this.eye, this.frame, at, by);
    if (motionStilled()) return this.see(to);
    this.goal = to;
    this.ask();
  }
  /** Pulled along. */
  pull(from: Eye, x: number, y: number): void {
    this.fly = this.goal = null;
    this.see(held({ ...from, x: from.x + x, y: from.y + y }, this.frame));
  }
  hold(): void {
    this.fly = this.goal = null;
  }
  private see(eye: Eye): void {
    this.eye = eye;
    this.dirty.below = this.dirty.above = this.dirty.moved = true;
    this.ask();
  }

  // ---------- the picture ----------
  private ask(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }
  private held(eye: Eye = this.eye): Held {
    return heldBy(this.frame, eye, this.model?.size ?? { w: 0, h: 0 }, this.ratio);
  }
  private readonly tick = (now: number): void => {
    this.raf = 0;
    const m = this.model;
    if (!m) return;
    const past = Math.min(64, this.last ? now - this.last : 16);
    let more = false;
    if (this.grow) {
      const g = this.grow;
      g.from ||= now;
      const s = eased(Math.min(1, (now - g.from) / GROWS));
      g.step(s);
      const mix = (a: number, b: number) => a + (b - a) * s;
      this.frame = { cx: mix(g.was.cx, m.frame.cx), cy: mix(g.was.cy, m.frame.cy), r: mix(g.was.r, m.frame.r) };
      if (g.ring) this.tree = this.beams = null;
      this.dirty = { below: true, above: true, moved: true };
      if (s >= 1) {
        this.grow = null;
        this.frame = m.frame;
        this.grid = gridOf(this.plan!);
        this.laid.stale = true;
      } else more = true;
    }
    if (this.fly) {
      const f = this.fly;
      f.from ||= now;
      const u = Math.min(1, (now - f.from) / f.ms);
      this.eye = f.at(f.ease(u));
      this.dirty.below = this.dirty.above = this.dirty.moved = true;
      if (u >= 0.62 && !f.named) f.named = this.laid.stale = true;
      if (u >= 1) this.fly = null;
      else more = true;
    } else if (this.goal) {
      const s = 1 - Math.exp(-past / DRAWS);
      const [e, g] = [this.eye, this.goal];
      const there = Math.abs(g.z / e.z - 1) < 0.002 && Math.hypot(g.x - e.x, g.y - e.y) < 0.4;
      this.eye = there ? g : { x: e.x + (g.x - e.x) * s, y: e.y + (g.y - e.y) * s, z: e.z + (g.z - e.z) * s };
      this.dirty.below = this.dirty.above = this.dirty.moved = true;
      if (there) this.goal = null;
      else more = true;
    }
    if (this.run) {
      this.run.from ||= now;
      const u = Math.min(1, (now - this.run.from) / RUNS);
      this.came = u >= 1 ? Infinity : u * (this.run.reach + 0.6);
      this.dirty.above = true;
      if (u >= 1) this.run = null;
      else more = true;
    }
    if (this.near !== this.eye.z > NEAR) this.onNear((this.near = this.eye.z > NEAR));
    if (this.dirty.moved) for (const told of this.watchers) told();
    if (m.colors && m.size.w && m.size.h && this.plan && this.below && this.above) more = this.paint(m, m.colors, this.plan, this.below, this.above, past) || more;
    this.dirty = { below: false, above: false, moved: false };
    this.last = more ? now : 0;
    if (more) this.ask();
  };

  private paint(m: Model, colors: Colors, plan: Plan, below: CanvasRenderingContext2D, above: CanvasRenderingContext2D, past: number): boolean {
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(m.size.w * ratio), Math.round(m.size.h * ratio)];
    for (const { canvas } of [below, above])
      if (canvas.width !== w || canvas.height !== h) {
        [canvas.width, canvas.height] = [w, h];
        this.dirty.below = this.dirty.above = true;
      }
    this.ratio = ratio;
    this.drawn = true;
    const v = this.held();
    if (this.dirty.below) {
      this.tree ??= branchesOf(plan, { colors, hues: m.hues, lit: m.lit, marks: m.light?.marks ?? null, small: false });
      paintTree(below, v, this.tree);
    }
    const fading = this.name(m, colors, plan, above, past);
    if (!this.dirty.above && !fading) return false;
    wipe(above, v);
    const hue = (id: string) => colors.line(m.hues[plan.ring.areaOf.get(id) ?? ""] ?? 200);
    paintWay(above, v, plan, [m.at, this.over], hue);
    if (m.light) {
      this.beams ??= beamsOf(plan, m.light, colors, m.focus);
      paintLight(above, v, plan, this.beams, colors, this.came, !!m.focus);
      paintMarks(above, v, plan, this.beams, colors, this.came, m);
    }
    if (this.over && this.ties.length) paintTies(above, v, plan, this.over, this.ties, colors);
    paintHere(above, v, plan, m.at, m.focus ? null : this.keys, colors);
    paintLabels(above, v, this.names.values(), colors);
    const note = this.noteBox();
    if (note && m.focus) paintStem(above, v, plan, m.focus, note, toneOf(m.light?.marks.get(m.focus) ?? "changes", colors));
    return fading;
  }

  // ---------- names ----------
  /** Which names there should be, laid out only when what is seen is another; between, those there are go with their places.
   *  True while one is still coming or going. */
  private name(m: Model, colors: Colors, plan: Plan, pen: CanvasRenderingContext2D, past: number): boolean {
    const [f, l] = [this.fly, this.laid];
    // on the way it keeps what is there at both ends, and names what it comes to before it arrives
    const eye = f ? f.to : this.eye;
    const by = eye.z / l.eye.z;
    const far = Math.hypot(eye.x - l.eye.x * by, eye.y - l.eye.y * by);
    if (!l.stale && !f && (by > 1.12 || by < 0.94 || far > 90 || (eye.z === 1) !== (l.eye.z === 1) || (!this.goal && (by !== 1 || far > 0.5)))) l.stale = true;
    if (l.stale && !this.grow) {
      this.laid = { eye, stale: false };
      const want = new Map((this.came === Infinity || eye.z > 1 ? this.layout(m, colors, plan, pen, eye) : []).map((x) => [x.id, x]));
      const passing = !!f && !f.named;
      for (const [id, had] of this.names) had.on = want.has(id);
      for (const [id, label] of want) {
        const had = this.names.get(id);
        if (had) had.label = label;
        else if (!passing) this.names.set(id, { label, alpha: 0, on: true });
      }
      this.dirty.above = true;
    }
    // while it grows no place stands where its name was
    if (this.grow) for (const n of this.names.values()) n.on = false;
    const step = motionStilled() ? 1 : past / FADES;
    let fading = false;
    for (const [id, n] of this.names) {
      const to = n.on ? 1 : 0;
      if (n.alpha === to && n.on) continue;
      n.alpha = n.on ? Math.min(1, n.alpha + step) : n.alpha - step;
      if (n.alpha <= 0) this.names.delete(id);
      if (n.alpha !== to) fading = true;
      this.dirty.above = true;
    }
    return fading;
  }
  private layout(m: Model, colors: Colors, plan: Plan, pen: CanvasRenderingContext2D, eye: Eye): Label[] {
    const all = eye.z < NAMES_FROM;
    const note = this.noteBox(eye);
    const wide = (text: string, bold: boolean): number => {
      const key = (bold ? "b" : "n") + text;
      let w = this.widths.get(key);
      if (w === undefined) {
        const font = `${bold ? 500 : 400} 100px ${colors.font}`;
        if (this.face !== font || pen.font !== font) pen.font = this.face = font;
        this.widths.set(key, (w = pen.measureText(text).width / 100));
      }
      return w;
    };
    const keep = [...m.keep, ...(note ? [{ x: note.x - 8, y: note.y - 8, w: note.w + 16, h: note.h + 16 }] : [])];
    const o: LabelAsk = { plan, grid: this.grid!, held: this.held(eye), colors, hues: m.hues, letters: m.letters, keep, marks: m.light?.marks ?? null, insets: m.insets, beams: m.light?.beams ?? null, focus: m.focus, origin: m.light?.origin ?? null, lit: m.lit, ties: this.ties, over: null, whole: m.whole, wide };
    if (!all) return labelsOf(o);
    // all of it is seen: the names round the ring are said by the window; the bare tree has room for its larger branches
    if (m.light || m.lit.size) return [];
    return rimLabels({ ...o, keep: [...keep, ...m.round] }, (id) => this.ends(id));
  }
  private readonly counted = new WeakMap<Ring, Map<string, number>>();
  private ends(id: string): number {
    const ring = this.model!.ring;
    let had = this.counted.get(ring);
    if (!had) this.counted.set(ring, (had = new Map()));
    const known = had.get(id);
    if (known !== undefined) return known;
    const n = (ring.kids.get(id) ?? []).reduce((sum, k) => sum + this.ends(k), 0) || 1;
    had.set(id, n);
    return n;
  }
}
