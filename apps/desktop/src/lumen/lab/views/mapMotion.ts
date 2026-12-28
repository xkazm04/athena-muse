// Moves the map from one picture to the next: every word and every line goes from where it is to where it belongs, in
// one clock, so that a strand never leaves its name. Nothing is laid out while it moves: words are carried by
// transforms and all lines are one canvas. What is new grows out of the ring, and its name comes when the strand is
// there; what is gone draws back. Calm lands at once.

import { bend, type Strand, type Thread, type Way } from "./mapLines";
import type { Lens, P } from "./mapPlan";
import { lasts, paint, type Bead, type Drawn, type Mood, type Tints } from "./mapPaint";
import type { Lights, Tier } from "./mapScene";

/** How a strand is drawn, beside where it runs. */
export interface Dress {
  tint: string;
  tier: Tier;
  draft: boolean;
  mood: Mood;
  /** A sign stands where it ends. */
  sign: boolean;
}

/** One picture of the map: where everything stands, on the map's own measure. */
export interface Look {
  /** The inner edge and the top of every word, and the side it runs to. */
  spots: ReadonlyMap<string, P & { dir: 1 | -1 }>;
  strands: readonly Strand[];
  dress: ReadonlyMap<string, Dress>;
  threads: readonly Thread[];
  beads: ReadonlyMap<string, Omit<Bead, "seen">>;
  lens: Lens;
  /** Where the window's corner lies on the map. */
  corner: P;
}

export interface How {
  /** Ms; 0 is at once. */
  ms: number;
  /** New ids that stand for old ones: a thought that came back from the daemon goes on from where it was written. */
  alias?: ReadonlyMap<string, string>;
  /** Everything grows out of the ring: the map is opened. */
  open?: boolean;
}

interface Going {
  from: Way;
  to: Way;
  /** Where on the ring it began and where it is to begin, the shorter way round. */
  was: number;
  at: number;
  folded: boolean;
  /** When it begins to grow or to go, and for how long, in ms of the clock; 0 for one that was there. */
  wait: number;
  come: boolean;
  gone: boolean;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;
const clamp = (t: number): number => Math.max(0, Math.min(1, t));
/** Ms a strand takes to grow, and between two of them: all there in under a second, however many come. */
const GROW = 440;
const NEXT = 60;
const MANY = 340;

export class Mover {
  private els = new Map<string, HTMLElement>();
  private middle: HTMLElement | null = null;
  private now = new Map<string, P & { dir: 1 | -1 }>();
  private from = new Map<string, P>();
  private came = new Map<string, number>();
  private lines = new Map<string, Going>();
  private drawn = new Map<string, Drawn>();
  private beads = new Map<string, Bead>();
  private wasBeads = new Map<string, P>();
  private lens: Lens = { x: 0, y: 0, rx: 1, ry: 1 };
  private wasLens: Lens | null = null;
  private look: Look | null = null;
  private marked: ReadonlyMap<string, NonNullable<Bead["as"]>> = new Map();
  private lit: Lights | null = null;
  private litAt = 0;
  private litFor = 0;
  private open = 0;
  private openTo = 0;
  private began = 0;
  private ms = 0;
  private long = 0;
  private woven = 1;
  private frame = 0;
  private painted = 0;
  private moves = true;
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private size = { width: 0, height: 0, dpr: 1 };
  /** For whoever measures: how many frames were drawn and how long the drawing of each took, in ms. */
  readonly spent: number[] = [];

  /** `onMove`: hears when it begins to move and when it stands still again. */
  constructor(
    private tints: () => Tints,
    private stilled: () => boolean,
    private onMove: (moves: boolean) => void = () => {},
  ) {}

  /** Where the lines are drawn. */
  on(canvas: HTMLCanvasElement | null): void {
    if (this.canvas === canvas) return;
    this.canvas = canvas;
    this.g = canvas?.getContext("2d") ?? null;
    this.size = { width: 0, height: 0, dpr: 1 };
  }

  /** The element of a word, or null when it goes. */
  put(id: string, el: HTMLElement | null): void {
    if (el) this.els.set(id, el);
    else this.els.delete(id);
  }
  putMiddle(el: HTMLElement | null): void {
    this.middle = el;
  }

  resize(width: number, height: number, dpr: number): void {
    if (this.size.width === width && this.size.height === height && this.size.dpr === dpr) return;
    this.size = { width, height, dpr };
    if (!this.canvas) return;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  }

  /** Goes to `look` from wherever everything is now. */
  show(look: Look, how: How): void {
    const still = this.stilled() || how.ms <= 0 || !this.g;
    const now = performance.now();
    const first = this.look === null;
    const { alias, open = false } = how;
    this.look = look;
    this.ms = still ? 0 : how.ms;
    this.began = now;
    let long = this.ms;
    const { x: cx, y: cy } = look.corner;
    // ---------- words ----------
    this.from.clear();
    const coming: string[] = [];
    for (const [id, spot] of look.spots) {
      const was = this.now.get(id) ?? (alias?.has(id) ? this.now.get(alias.get(id)!) : undefined);
      if (was && was.dir === spot.dir) this.from.set(id, { x: was.x, y: was.y });
      else if (was) this.from.set(id, { x: spot.x - cx, y: was.y });
      else coming.push(id);
    }
    for (const id of [...this.now.keys()]) if (!look.spots.has(id)) this.now.delete(id);
    // ---------- lines ----------
    const before = this.lines;
    const next = new Map<string, Going>();
    let nth = 0;
    const oldOf = (id: string) => this.drawn.get(id) ?? (alias?.has(id) ? this.drawn.get(alias.get(id)!) : undefined);
    const comes = (old: Drawn | undefined) => !still && (open || !old || old.grown === 0);
    const apart = Math.min(NEXT, MANY / Math.max(1, look.strands.filter((s) => comes(oldOf(s.id))).length));
    const waits = new Map<string, number>();
    for (const s of look.strands) {
      const old = oldOf(s.id);
      const come = comes(old);
      const wait = come ? (open ? 0 : this.ms * 0.55) + apart * nth++ : 0;
      if (come) waits.set(s.id, wait);
      const to = moved(s.way, -cx, -cy);
      next.set(s.id, { from: come || !old ? to : old.way, to, was: come || !old ? s.at : round(old.at, s.at), at: s.at, folded: s.folded, wait, come, gone: false });
      if (come) long = Math.max(long, wait + GROW);
    }
    if (!still)
      for (const [id, old] of before) {
        if (next.has(id) || old.gone || [...(alias?.values() ?? [])].includes(id)) continue;
        const d = this.drawn.get(id);
        if (d && d.seen > 0) next.set(id, { ...old, from: d.way, to: d.way, was: d.at, at: d.at, wait: 0, come: false, gone: true });
      }
    this.lines = next;
    for (const id of [...this.drawn.keys()]) if (!next.has(id)) this.drawn.delete(id);
    this.came.clear();
    if (!still) for (const id of coming) this.came.set(id, first && !open ? 0 : (waits.get(id) ?? (open ? 120 : this.ms * 0.5)) + (waits.has(id) ? GROW * 0.62 : 0));
    // ---------- the middle and the hubs ----------
    this.wasLens = first || still ? null : { ...this.lens };
    this.wasBeads.clear();
    for (const [id, b] of this.beads) this.wasBeads.set(id, b.at);
    this.beads.clear();
    this.long = still ? 0 : long;
    this.woven = still || !open ? 1 : 0;
    this.tick(now);
  }

  /** How everything is drawn changed, not where it stands. */
  dress(dress: Look["dress"]): void {
    if (!this.look) return;
    this.look = { ...this.look, dress };
    this.wake();
  }

  /** Branches whose strands come together under a sign in place of a ring, or that say nothing now. */
  signs(as: ReadonlyMap<string, NonNullable<Bead["as"]>>): void {
    if (as.size === this.marked.size && [...as].every(([id, x]) => this.marked.get(id) === x)) return;
    this.marked = as;
    this.wake();
  }

  light(lit: Lights | null): void {
    if (same(this.lit, lit)) return;
    this.lit = lit;
    this.litFor = lit && !this.stilled() ? lasts(lit) : 0;
    this.litAt = this.litFor ? performance.now() : 0;
    this.wake();
  }

  /** The middle opens to be read in, or closes to the ring. */
  opened(open: boolean): void {
    const to = open ? 1 : 0;
    if (this.openTo === to) return;
    this.openTo = to;
    if (this.stilled()) this.open = to;
    this.wake();
  }

  /** The page's colours changed. */
  recolour(): void {
    this.wake();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** Where a word stands in the window now. */
  spot(id: string): P | undefined {
    return this.now.get(id);
  }

  /** The threads in the window, worked out once for each picture. */
  private rested: { look: Look; threads: Thread[] } | null = null;
  private resting(look: Look): Thread[] {
    const { x, y } = look.corner;
    if (this.rested?.look.threads !== look.threads || this.rested.look.corner !== look.corner) this.rested = { look, threads: x || y ? look.threads.map((t) => ({ ...t, way: moved(t.way, -x, -y) })) : [...look.threads] };
    return this.rested.threads;
  }

  private wake(): void {
    if (!this.frame) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(t: number): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const { look } = this;
    if (!look) return;
    const start = performance.now();
    const since = Math.max(0, t - this.began);
    const moving = since < this.long;
    const p = this.ms ? ease(clamp(since / this.ms)) : 1;
    const { x: cx, y: cy } = look.corner;
    for (const [id, spot] of look.spots) {
      const el = this.els.get(id);
      const from = this.from.get(id);
      let x = spot.x - cx;
      let y = spot.y - cy;
      if (from && p < 1) {
        x = from.x + (x - from.x) * p;
        y = from.y + (y - from.y) * p;
      } else {
        x = Math.round(x);
        y = Math.round(y);
      }
      this.now.set(id, { x, y, dir: spot.dir });
      if (!el) continue;
      // words that run to the left hang by their right edge, so nothing has to know how wide they are
      el.style.transform = `translate(${spot.dir === 1 ? x : x - this.size.width}px, ${y}px)`;
      const came = this.came.get(id);
      const there = came === undefined || !moving ? 1 : clamp((since - came) / 260);
      const opacity = there < 1 ? String(there) : "";
      if (el.style.opacity !== opacity) el.style.opacity = opacity;
    }
    for (const [id, l] of this.lines) {
      const d = look.dress.get(id) ?? this.drawn.get(id);
      if (!d) continue;
      const way = p >= 1 || l.from === l.to ? l.to : mixed(l.from, l.to, p);
      const grown = l.come && moving ? ease(clamp((since - l.wait) / GROW)) : 1;
      const seen = l.gone ? 1 - clamp(since / 260) : 1;
      this.drawn.set(id, { id, at: p >= 1 ? l.at : l.was + (l.at - l.was) * p, way, folded: l.folded, tint: d.tint, tier: d.tier, draft: d.draft, mood: d.mood, sign: d.sign ? (look.spots.get(id)?.dir ?? 0) : 0, grown, seen });
      if (l.gone && seen <= 0) {
        this.lines.delete(id);
        this.drawn.delete(id);
      }
    }
    const { lens } = look;
    const was = this.wasLens;
    const aim = { x: lens.x - cx, y: lens.y - cy, rx: lens.rx, ry: lens.ry };
    this.lens = was && p < 1 ? { x: was.x + (aim.x - was.x) * p, y: was.y + (aim.y - was.y) * p, rx: was.rx + (aim.rx - was.rx) * p, ry: was.ry + (aim.ry - was.ry) * p } : aim;
    if (this.middle) this.middle.style.transform = `translate(${Math.round(this.lens.x)}px, ${Math.round(this.lens.y)}px)`;
    for (const [id, b] of look.beads) {
      const from = this.wasBeads.get(id);
      const at = { x: b.at.x - cx, y: b.at.y - cy };
      this.beads.set(id, { ...b, at: from && p < 1 ? { x: from.x + (at.x - from.x) * p, y: from.y + (at.y - from.y) * p } : at, seen: from || !moving ? 1 : clamp(since / 300) });
    }
    if (this.woven < 1) this.woven = moving ? clamp((since - 260) / 600) : 1;
    // ---------- the light, and the middle that opens ----------
    let more = moving;
    if (this.open !== this.openTo) {
      const by = clamp((t - (this.painted || t - 16)) / 220);
      this.open = this.openTo > this.open ? Math.min(1, this.open + by) : Math.max(0, this.open - by);
      if (this.open !== this.openTo) more = true;
    }
    let light: number | null = null;
    if (this.litAt) {
      light = (t - this.litAt) / 1000;
      if (light >= this.litFor) {
        light = null;
        this.litAt = 0;
      } else more = true;
    }
    if (this.g) {
      const { width, height, dpr } = this.size;
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.g.clearRect(0, 0, width, height);
      const threads = this.woven <= 0 ? [] : p >= 1 ? this.resting(look) : look.threads.flatMap((x) => {
        const [a, b] = [this.drawn.get(x.from), this.drawn.get(x.to)];
        return a && b ? [{ ...x, way: bend(this.lens, a.at, b.at) }] : [];
      });
      paint(this.g, { lens: this.lens, strands: [...this.drawn.values()], threads, woven: this.woven, lit: this.lit, since: light === null ? null : Math.max(0, light), open: this.open, beads: [...this.beads].map(([id, b]) => (this.marked.has(id) ? { ...b, as: this.marked.get(id)! } : b)) }, this.tints());
    }
    this.painted = more ? t : 0;
    if (more !== this.moves) this.onMove((this.moves = more));
    if (this.spent.length < 4000) this.spent.push(performance.now() - start);
    if (more) this.wake();
  }
}

/** `a` as the same place on the ring, less than half a turn from `b`. */
const round = (a: number, b: number): number => (a - b > 0.5 ? a - 1 : b - a > 0.5 ? a + 1 : a);
const moved = (way: Way, dx: number, dy: number): Way => (dx || dy ? way.map((n, i) => n + (i % 2 ? dy : dx)) : way);
const mixed = (from: Way, to: Way, p: number): Way => to.map((n, i) => from[i]! + (n - from[i]!) * p);

function same(a: Lights | null, b: Lights | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.from.size !== b.from.size || a.ties.size !== b.ties.size) return false;
  for (const id of a.from) if (!b.from.has(id)) return false;
  for (const [id, { how, step }] of a.ties) if (b.ties.get(id)?.how !== how || b.ties.get(id)?.step !== step) return false;
  return true;
}
