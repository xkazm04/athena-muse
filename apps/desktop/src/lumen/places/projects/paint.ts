// The sky as it is drawn (ADR 0197): one canvas under the page, and one camera over one sky. The ground of faint
// stars in its depths, the figures and every project's star with its road round it are painted here, and nothing of
// it is an element. A picture is drawn only while something moves: the camera on its way, a light that comes or goes
// under the hand, a star that is new. At rest nothing is drawn at all. No React, no layout: the page gives it the sky
// once (`scene`), and from then on only where to look (`view`) and what the hand is on (`hand`).

import { motionStilled } from "../../../ui/look";
import { FIELD, type FigureName, figureOf } from "./figures";
import { BEYOND, type Box, type Cam, deep, type Ground, type Look, mix, type Money, through, WHOLE, zoomOf } from "./sky";

export interface PaintStar {
  id: string;
  /** Where it stands in the whole sky. */
  x: number;
  y: number;
  look: Look;
  /** Its name stands apart from it, and a thin line leads there. */
  lead: readonly [x: number, y: number] | null;
}
export interface PaintPart {
  name: string;
  figure: FigureName | null;
  box: Box;
  tilt: number;
  ring: number;
  stars: PaintStar[];
  /** Where words stand in it from afar: its name, and the names of its stars. No line is drawn behind them. */
  words: readonly Box[];
}
/** A thin line from a star to what is said of it from near, in px of the window: x and y in turn. */
export interface Leader {
  id: string;
  waits: boolean;
  d: readonly number[];
}
export interface View {
  cam: Cam;
  /** The constellation that is near, and how far the roads go round its stars there. */
  near: string | null;
  ring: number;
  leaders: readonly Leader[];
  /** The project that is talked about. */
  talk: string | null;
}

/** So long the camera is on its way from one view to the next, and its pace: it sets out at once but not with a jolt,
 *  and arrives softly. The page's own marks go the same way (`--lm-portfolio-fly` and `--lm-portfolio-pace` in projects.css), so a star
 *  and its name leave and arrive together. */
export const FLY_MS = 680;
const PACE = [0.3, 0.2, 0.1, 1] as const;
/** How fast a light follows the hand, and the ground the hand's place, in ms. */
const LIGHT_MS = 90;
const DUST_MS = 160;
const LEAN_MS = 300;
/** The depths of the ground go so many px with the hand, the nearer the further. */
const LEANS = [2, 4, 8, 15];
/** A star comes in so many ms; the constellations come one after the other, so far apart; and a new one is greeted
 *  by a ring that goes out from it for so long. */
const COMES_MS = 280;
const AFTER_MS = 15;
const GREET_MS = 900;
/** A figure nobody has seen yet is drawn line by line, for so long. */
const TRACE_MS = 1100;

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** A pace of the page's sheets as a number: how far something is at the share `t` of its time. */
export function paceOf([x1, y1, x2, y2]: readonly [number, number, number, number]): (t: number) => number {
  const at = (a: number, b: number, s: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i++) {
      const s = (low + high) / 2;
      if (at(x1, x2, s) < t) low = s;
      else high = s;
    }
    return at(y1, y2, (low + high) / 2);
  };
}
const pace = paceOf(PACE);

/** A light that follows where it should be, a little later. */
class Light {
  to: number;
  constructor(public v: number) {
    this.to = v;
  }
  /** One step on; true while it is still on its way. */
  step(share: number, fine = 0.004): boolean {
    if (this.v === this.to) return false;
    this.v += (this.to - this.v) * share;
    if (Math.abs(this.to - this.v) < fine) this.v = this.to;
    return this.v !== this.to;
  }
}
/** Something that goes with the camera, from where it was when the camera set out. */
class Tied {
  from: number;
  to: number;
  constructor(public v: number) {
    this.from = this.to = v;
  }
  aim(to: number): void {
    this.from = this.v;
    this.to = to;
  }
}

interface PartNow {
  part: PaintPart;
  lines: Path2D | null;
  breath: Path2D | null;
  free: readonly (readonly [number, number])[];
  long: number;
  seen: Light;
  lit: Light;
  near: Tied;
  there: Tied;
  ringNear: number;
  /** When its lines began to be drawn; 0: they stand. */
  traced: number;
  stars: StarNow[];
}
interface StarNow {
  star: PaintStar;
  at: Light;
  lit: Light;
  /** When it begins to come, and when a ring went out from it; 0: it is there, none goes. */
  comes: number;
  greeted: number;
}

interface Inks {
  bg: string;
  ink: string;
  cool: string;
  hot: string;
  you: string;
  /** The quiet tones behind the stars, in the person's hue or hers (palettes.css): the light of the milky way, and its
   *  dust and the lines of the vault. */
  night: string;
  line: string;
  /** A light page: its stars are ink. */
  day: boolean;
  tier: string;
}
type Tone = Look["tone"];
interface Sprites {
  glow: Record<Tone, HTMLCanvasElement>;
  rays: Record<Tone, HTMLCanvasElement>;
}

/** When the window has a moment, and soon in any case. */
const later = (does: () => void): number => (typeof requestIdleCallback === "function" ? requestIdleCallback(does, { timeout: 120 }) : window.setTimeout(does, 30));
const cancelLater = (id: number): void => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(id) : window.clearTimeout(id));

/** A window that can draw: a test's has no canvas to draw on, and says so loudly when asked. */
export const draws = (): boolean => typeof CanvasRenderingContext2D !== "undefined";

const made = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null => {
  if (!draws()) return null;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  const c = canvas.getContext("2d");
  return c ? [canvas, c] : null;
};

/** A colour of the sheets as red, green and blue: asked of a canvas once, and kept. */
const RGB = new Map<string, [number, number, number]>();
function rgbOf(colour: string): [number, number, number] {
  const kept = RGB.get(colour);
  if (kept) return kept;
  const hex = /^#([0-9a-f]{6})$/i.exec(colour);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    const is: [number, number, number] = [n >> 16, (n >> 8) & 255, n & 255];
    RGB.set(colour, is);
    return is;
  }
  // any other way a sheet writes a colour: a canvas knows it. It is one that is read, so it is kept off the graphics card.
  const c = draws() ? document.createElement("canvas").getContext("2d", { willReadFrequently: true }) : null;
  if (!c) return [255, 255, 255];
  c.fillStyle = colour;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  const is: [number, number, number] = [r ?? 255, g ?? 255, b ?? 255];
  RGB.set(colour, is);
  return is;
}

/** The vault of the sky: where its lines meet, of the window's size; how many rings go round that place down to the
 *  horizon and how many lines to either side, how far apart at most, in radians; and how light they are. */
const VAULT = { x: 0.5, y: -0.34, rings: 5, rays: 6, wide: 1.25, light: 0.2 };

const GLOW_PX = 64;
const RAYS_PX = 96;
/** The light round a star and its rays, drawn once in each colour, and kept from one visit of the page to the next. */
let spritesKept: { key: string; sprites: Sprites | null } | null = null;
function spritesOf(inks: Inks): Sprites | null {
  const key = `${inks.you} ${inks.cool} ${inks.hot}`;
  if (spritesKept?.key !== key) spritesKept = { key, sprites: drawSprites(inks) };
  return spritesKept.sprites;
}
function drawSprites(inks: Inks): Sprites | null {
  const one = (colour: string, kind: "glow" | "rays"): HTMLCanvasElement | null => {
    const size = kind === "glow" ? GLOW_PX : RAYS_PX;
    const got = made(size, size);
    if (!got) return null;
    const [canvas, c] = got;
    const [r, g, b] = rgbOf(colour);
    const of = (a: number) => `rgba(${r},${g},${b},${a})`;
    const m = size / 2;
    if (kind === "glow") {
      const light = c.createRadialGradient(m, m, 0, m, m, m);
      for (const [at, a] of [[0, 1], [0.1, 0.72], [0.24, 0.4], [0.45, 0.17], [0.7, 0.05], [1, 0]] as const) light.addColorStop(at, of(a));
      c.fillStyle = light;
      c.fillRect(0, 0, size, size);
    } else {
      for (const turn of [0, Math.PI / 2]) {
        c.save();
        c.translate(m, m);
        c.rotate(turn);
        const ray = c.createLinearGradient(-m, 0, m, 0);
        for (const [at, a] of [[0, 0], [0.3, 0.3], [0.5, 1], [0.7, 0.3], [1, 0]] as const) ray.addColorStop(at, of(a));
        c.fillStyle = ray;
        c.beginPath();
        c.moveTo(-m, 0);
        c.lineTo(0, -1.25);
        c.lineTo(m, 0);
        c.lineTo(0, 1.25);
        c.closePath();
        c.fill();
        c.restore();
      }
    }
    return canvas;
  };
  const all = (kind: "glow" | "rays") => ({ you: one(inks.you, kind), hers: one(kind === "glow" ? inks.cool : inks.hot, kind), over: one(inks.cool, kind) });
  const [glow, rays] = [all("glow"), all("rays")];
  return Object.values(glow).every(Boolean) && Object.values(rays).every(Boolean) ? ({ glow, rays } as Sprites) : null;
}

/** The dust of the milky way is many, and its light is wide: both are drawn once, on a sheet of their own, and laid
 *  under every picture. Kept from one visit of the page to the next. */
let dusted: { key: string; sheet: HTMLCanvasElement } | null = null;
const dustKey = (w: number, h: number, horizon: number, inks: Inks) => `${w} ${h} ${horizon} ${inks.line} ${inks.night}`;
/** The sheet of an earlier visit, if it is of this window and these colours. */
const dustKept = (w: number, h: number, horizon: number, inks: Inks) => (dusted?.key === dustKey(w, h, horizon, inks) ? dusted.sheet : null);
function dustOf(ground: Ground | undefined, w: number, h: number, horizon: number, inks: Inks): HTMLCanvasElement | null {
  if (!ground || !w || !h) return null;
  const key = dustKey(w, h, horizon, inks);
  if (dusted?.key === key) return dusted.sheet;
  const got = made(w * (1 + BEYOND * 2), h * (1 + BEYOND * 2));
  if (!got) return null;
  const [sheet, c] = got;
  const [ox, oy] = [BEYOND * w, BEYOND * h];
  const [r, g, b] = rgbOf(inks.night);
  // by day it is the same sky in ink, and a cloud of ink is no light
  const of = (a: number) => `rgba(${r},${g},${b},${a * (inks.day ? 0.45 : 1)})`;
  // the light of the milky way: three bright places, and its band from the lower left to the upper right
  for (const [x, y, rx, ry, a] of [[0.24, 0.74, 0.24, 0.2, 0.24], [0.55, 0.46, 0.3, 0.22, 0.19], [0.82, 0.22, 0.22, 0.2, 0.22]] as const) {
    c.save();
    c.translate(ox + x * w, oy + y * h);
    c.scale(rx * w, ry * h);
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, of(a));
    light.addColorStop(1, of(0));
    c.fillStyle = light;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  const across = Math.hypot(w, h);
  const [dx, dy, long] = [h / across, w / across, (2 * w * h) / across];
  const band = c.createLinearGradient(ox + w / 2 - (dx * long) / 2, oy + h / 2 - (dy * long) / 2, ox + w / 2 + (dx * long) / 2, oy + h / 2 + (dy * long) / 2);
  for (const [at, a] of [[0.36, 0], [0.46, 0.16], [0.53, 0.16], [0.65, 0]] as const) band.addColorStop(at, of(a));
  c.fillStyle = band;
  c.fillRect(0, 0, sheet.width, sheet.height);
  // the vault: lines that meet over the window, and rings round that place. One looks up into it.
  const [zx, zy, foot] = [ox + w * VAULT.x, oy + h * VAULT.y, horizon - h * VAULT.y];
  c.strokeStyle = inks.line;
  c.lineWidth = 1;
  c.globalAlpha = VAULT.light * (inks.day ? 1.6 : 1);
  c.setLineDash([1.2, 5.6]);
  for (let k = 1; k <= VAULT.rings; k++) {
    c.beginPath();
    c.arc(zx, zy, (foot * k) / VAULT.rings, 0, Math.PI);
    c.stroke();
  }
  c.setLineDash([]);
  c.globalAlpha = VAULT.light * 0.38 * (inks.day ? 1.6 : 1);
  for (let k = -VAULT.rays; k <= VAULT.rays; k++) {
    const a = Math.PI / 2 + (k * VAULT.wide) / VAULT.rays;
    c.beginPath();
    c.moveTo(zx + foot * 0.18 * Math.cos(a), zy + foot * 0.18 * Math.sin(a));
    c.lineTo(zx + foot * 1.6 * Math.cos(a), zy + foot * 1.6 * Math.sin(a));
    c.stroke();
  }
  c.fillStyle = inks.line;
  c.globalAlpha = ground.light;
  const half = ground.px / 2;
  for (let i = 0; i < ground.at.length; i += 2) c.fillRect(ground.at[i]! + ox - half, ground.at[i + 1]! + oy - half, ground.px, ground.px);
  dusted = { key, sheet };
  return sheet;
}

export class Painter {
  private readonly c: CanvasRenderingContext2D | null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  /** The horizon: under it nothing of the sky is drawn, until a talk has the whole window. */
  private horizon = 0;
  private inks: Inks | null = null;
  private sprites: Sprites | null = null;
  private ground: Ground[] = [];
  private dust: HTMLCanvasElement | null = null;
  /** How much of the dust is there: it comes in softly when it comes after the first picture. */
  private readonly dusty = new Light(0);
  private strews = 0;
  private parts: PartNow[] = [];
  private stars = new Map<string, StarNow>();
  private leaders: readonly Leader[] = [];

  private cam: Cam = WHOLE;
  private camFrom: Cam = WHOLE;
  private camTo: Cam = WHOLE;
  /** When the camera set out, by the clock of the pictures; null until the first picture of the way. */
  private began: number | null = null;
  private ms = 0;
  private flies = false;
  private readonly far = new Tied(1);
  private readonly talk = new Tied(0);
  private readonly lead = new Tied(0);
  /** The rings show what each project cost, and not its road. */
  private readonly costs = new Light(0);
  private talked: string | null = null;
  private near: string | null = null;
  private readonly lean = [new Light(0), new Light(0)] as const;

  private raf = 0;
  private last = 0;
  private gone = false;
  /** The sky was shown before: nothing comes in again. */
  private shown = false;
  /** The time of what comes in, in ms: it goes on only with the pictures that are drawn, and no faster than they should
   *  come. A window that was kept from drawing shows all of an entrance afterwards, and not its end. */
  private clock = 1;

  /** The frame says who is worn and in which colour (avatar/worn.ts): the same sky in other inks, and no picture for a
   *  change of the frame that changes none of them. */
  private readonly worn = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.inks && JSON.stringify(this.inked()) !== JSON.stringify(this.inks) && this.colours());

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.c = draws() ? canvas.getContext("2d") : null;
    const frame = canvas.closest("[data-lumen]");
    if (frame) this.worn?.observe(frame, { attributes: true, attributeFilter: ["data-palette", "data-her", "data-accent", "style"] });
  }

  /** The window's size, and the colours of its sheets: read again when either changes. */
  size(w: number, h: number, horizon: number, ground: Ground[]): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.horizon = horizon;
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      [this.w, this.h, this.dpr] = [w, h, dpr];
      [this.canvas.width, this.canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
    }
    this.ground = ground;
    this.colours();
  }

  private inked(): Inks {
    const css = getComputedStyle(this.canvas);
    const of = (name: string, or: string) => css.getPropertyValue(name).trim() || or;
    const bg = of("--lm-mt-bg", "#04060c");
    const [r, g, b] = rgbOf(bg);
    // the canvas has the light of the milky way as its own colour (projects.css)
    return { bg, ink: of("--lm-mt-ink", "#eff4ff"), cool: of("--lm-mt-cool", "#aac4ff"), hot: of("--lm-mt-hot", "#f3f7ff"), you: of("--lm-mt-you", "#ffbe7a"), night: css.color || "#5a6fb0", line: of("--lm-quiet-line", "#aac4ff"), day: r + g + b > 380, tier: document.documentElement.getAttribute("data-tier") ?? "full" };
  }

  colours(): void {
    this.inks = this.inked();
    this.sprites = this.c ? spritesOf(this.inks) : null;
    // the dust of the milky way is many: where it is not kept from an earlier visit, it comes after the first picture
    this.dust = this.c && this.inks.tier !== "plain" ? dustKept(this.w, this.h, this.horizon, this.inks) : null;
    this.dusty.v = this.dusty.to = this.dust ? 1 : 0;
    if (this.strews) cancelLater(this.strews);
    this.strews = 0;
    if (this.c && !this.dust && this.inks.tier !== "plain")
      this.strews = later(() => {
        this.strews = 0;
        if (this.gone || !this.inks) return;
        this.dust = dustOf(this.ground[0], this.w, this.h, this.horizon, this.inks);
        this.dusty.to = 1;
        if (motionStilled()) this.dusty.v = 1;
        this.ask();
      });
    this.ask();
  }

  /** The whole sky: its constellations and their stars. `first`: nobody has seen these figures yet, so they are drawn
   *  line by line. What was there keeps its light; a star that is new is greeted. */
  scene(parts: readonly PaintPart[], first = false): void {
    const now = this.clock;
    const still = motionStilled() || this.inks?.tier === "plain";
    const [parted, starred] = [new Map(this.parts.map((p) => [p.part.name, p])), this.stars];
    const begins = !this.shown && parts.length > 0;
    this.stars = new Map();
    this.parts = parts.map((part, n) => {
      const was = parted.get(part.name);
      const figure = part.figure ? figureOf(part.figure) : null;
      const drawn = typeof Path2D === "undefined" || !figure ? null : was && was.part.figure === part.figure ? [was.lines, was.breath] : [new Path2D(figure.path), new Path2D(figure.breath)];
      const is: PartNow = {
        part,
        lines: drawn?.[0] ?? null,
        breath: drawn?.[1] ?? null,
        free: figure ? figure.joints.slice(part.stars.length).map(([x, y]) => [x * FIELD.w, y * FIELD.h] as const) : [],
        long: figure ? figure.edges.reduce((all, [a, b]) => all + Math.hypot((figure.joints[a]![0] - figure.joints[b]![0]) * FIELD.w, (figure.joints[a]![1] - figure.joints[b]![1]) * FIELD.h), 0) : 0,
        seen: was?.seen ?? new Light(0),
        lit: was?.lit ?? new Light(1),
        near: was?.near ?? new Tied(0),
        there: was?.there ?? new Tied(this.near === null || this.near === part.name ? 1 : 0),
        ringNear: was?.ringNear ?? part.ring,
        traced: was?.traced ?? (begins && first && !still ? now + n * AFTER_MS * 2 : 0),
        stars: [],
      };
      is.stars = part.stars.map((star) => {
        const old = starred.get(star.id);
        const waits = star.look.tone === "you";
        const one: StarNow = {
          star,
          at: old?.at ?? new Light(0),
          lit: old?.lit ?? new Light(1),
          // what waits is there with the first picture; the rest comes after it, one constellation after the other
          comes: old ? old.comes : still ? 0 : begins ? (waits ? 0 : now + 50 + n * AFTER_MS) : this.shown ? now : 0,
          greeted: old ? (old.star.look.tone !== "over" && star.look.tone === "over" && !still ? now : old.greeted) : this.shown && !still ? now : 0,
        };
        this.stars.set(star.id, one);
        return one;
      });
      return is;
    });
    if (parts.length) this.shown = true;
    this.ask();
  }

  /** Where to look from now on. The camera goes there from where it is, also in the middle of another way. */
  view(view: View, ms = FLY_MS): void {
    // the same view again, as when a minute has passed: nothing sets out
    if (!this.flies && view.near === this.near && (view.talk ?? null) === (this.talk.to ? this.talked : null) && view.cam.every((v, i) => Math.abs(v - this.cam[i]!) < 1e-6)) {
      if (view.leaders.length) this.leaders = view.leaders;
      for (const p of this.parts) if (p.part.name === view.near) p.ringNear = view.ring;
      return this.ask();
    }
    const jump = ms <= 0 || motionStilled() || !this.shown;
    [this.camFrom, this.camTo, this.began, this.ms, this.flies] = [this.cam, view.cam, null, ms, !jump];
    this.near = view.near;
    for (const p of this.parts) {
      const near = view.near === p.part.name;
      p.near.aim(near ? 1 : 0);
      p.there.aim(view.near === null || near ? 1 : 0);
      if (near) p.ringNear = view.ring;
    }
    this.far.aim(view.near === null && view.talk === null ? 1 : 0);
    this.talk.aim(view.talk ? 1 : 0);
    if (view.talk) this.talked = view.talk;
    // the lines of another constellation do not turn into these
    if (view.leaders !== this.leaders && view.leaders.length) this.lead.v = 0;
    if (view.leaders.length) this.leaders = view.leaders;
    this.lead.aim(view.leaders.length && !view.talk ? 1 : 0);
    if (jump) this.arrive();
    this.ask();
  }

  /** What the hand, or the keyboard, is on: a project, and a constellation. */
  hand(at: string | null, over: string | null): void {
    let moves = false;
    const aim = (light: Light, to: number) => {
      if (light.to !== to) moves = true;
      light.to = to;
    };
    for (const p of this.parts) {
      aim(p.seen, p.part.name === over ? 1 : 0);
      for (const s of p.stars) aim(s.at, s.star.id === at ? 1 : 0);
    }
    if (moves) this.ask();
  }

  /** The rings turn into what each project cost this month, or back into the roads. */
  spending(on: boolean): void {
    if (this.costs.to === (on ? 1 : 0)) return;
    this.costs.to = on ? 1 : 0;
    this.ask();
  }

  /** What is looked for is lit, and the rest steps back; null: nothing is. */
  find(lit: ReadonlySet<string> | null): void {
    let moves = false;
    const aim = (light: Light, to: number) => {
      if (light.to !== to) moves = true;
      light.to = to;
    };
    for (const p of this.parts) {
      aim(p.lit, !lit || p.stars.some((s) => lit.has(s.star.id)) ? 1 : 0.3);
      for (const s of p.stars) aim(s.lit, !lit || lit.has(s.star.id) ? 1 : 0.14);
    }
    if (moves) this.ask();
  }

  /** The ground leans with the hand: -0.5 to 0.5 across and down. */
  leans(x: number, y: number): void {
    if (motionStilled() || this.inks?.tier === "plain") return;
    [this.lean[0].to, this.lean[1].to] = [x, y];
    this.ask();
  }

  /** A press is answered at the star itself, before anything else is known of it. */
  press(id: string): void {
    const star = this.stars.get(id);
    if (!star || motionStilled()) return;
    star.greeted = this.clock;
    this.ask();
  }

  /** How the sky is seen at this moment. */
  seen(): Cam {
    return this.cam;
  }

  /** The page goes: no picture after this one. */
  end(): void {
    this.gone = true;
    this.worn?.disconnect();
    if (this.strews) cancelLater(this.strews);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private arrive(): void {
    this.cam = this.camTo;
    this.flies = false;
    for (const p of this.parts) [p.near.v, p.there.v] = [p.near.to, p.there.to];
    [this.far.v, this.talk.v, this.lead.v] = [this.far.to, this.talk.to, this.lead.to];
  }

  private ask(): void {
    if (this.raf || this.gone || !this.c || typeof requestAnimationFrame === "undefined") return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.picture);
  }

  private readonly picture = (ts: number): void => {
    this.raf = 0;
    if (this.gone) return;
    const dt = this.last ? Math.min(64, ts - this.last) : 16;
    this.last = ts;
    this.clock += Math.min(dt, 34);
    const now = this.clock;
    let moves = false;

    if (this.flies) {
      this.began ??= ts;
      const t = this.ms > 0 ? (ts - this.began) / this.ms : 1;
      if (t >= 1) this.arrive();
      else {
        const e = pace(t);
        this.cam = mix(this.camFrom, this.camTo, e);
        // what grows goes with the camera; what comes and goes does so evenly, by the clock
        const go = (x: Tied, by: number, late = 0, soon = 1) => (x.v = x.from + (x.to - x.from) * smooth((by - late) / (soon - late)));
        for (const p of this.parts) {
          go(p.near, e);
          // what is left behind is gone before the half of the time, and what comes back is there after it
          if (p.there.to < p.there.from) go(p.there, t, 0, 0.45);
          else go(p.there, t, 0.2, 0.8);
        }
        go(this.far, t, this.far.to ? 0.3 : 0, this.far.to ? 0.8 : 0.3);
        go(this.talk, e);
        if (this.lead.to) go(this.lead, t, 0.5, 0.9);
        else go(this.lead, t, 0, 0.2);
        moves = true;
      }
    }
    // where motion is not wanted, a light is there or it is not: nothing comes slowly
    const still = motionStilled();
    const light = still ? 1 : 1 - Math.exp(-dt / LIGHT_MS);
    for (const p of this.parts) {
      if (p.seen.step(light)) moves = true;
      if (p.lit.step(light)) moves = true;
      if (p.traced && now - p.traced < TRACE_MS) moves = true;
      else p.traced = 0;
      for (const s of p.stars) {
        if (s.at.step(light)) moves = true;
        if (s.lit.step(light)) moves = true;
        if (s.comes && now - s.comes < COMES_MS) moves = true;
        else s.comes = 0;
        if (s.greeted && now - s.greeted < GREET_MS) moves = true;
        else s.greeted = 0;
      }
    }
    if (this.costs.step(light)) moves = true;
    if (this.dusty.step(still ? 1 : 1 - Math.exp(-dt / DUST_MS))) moves = true;
    const leans = 1 - Math.exp(-dt / LEAN_MS);
    for (const l of this.lean) if (l.step(leans, 0.012)) moves = true;

    this.draw(now);
    if (moves) this.raf = requestAnimationFrame(this.picture);
  };

  // ---------- one picture ----------

  private draw(now: number): void {
    const { c, inks, w, h, dpr, cam } = this;
    if (!c || !inks) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const zoom = zoomOf(cam);
    const plain = inks.tier === "plain";
    // behind a talk there are words to read: the sky is quieter, and it is all round
    const quiet = 1 - this.talk.v * 0.45;
    c.save();
    c.beginPath();
    c.rect(0, 0, w, this.horizon + (h - this.horizon) * smooth(this.talk.v));
    c.clip();

    // the figures: thin lines, and the outline of the thing, stronger in the one that is pointed at
    const figures = 1 - this.talk.v * 0.7;
    /** A figure's own field under the pen; how much of it is there, and a px of the window in it. */
    const field = (p: PartNow): [there: number, px: number] => {
      const there = p.there.v * figures * p.lit.v;
      if (there < 0.01 || !p.lines || !p.breath) return [0, 0];
      const { box, tilt } = p.part;
      const k = box.w / FIELD.w;
      c.setTransform(dpr * cam[0], dpr * cam[1], dpr * cam[2], dpr * cam[3], dpr * cam[4], dpr * cam[5]);
      c.translate(box.x + box.w / 2, box.y + box.h / 2);
      c.rotate((tilt * Math.PI) / 180);
      c.scale(k, k);
      c.translate(-FIELD.w / 2, -FIELD.h / 2);
      return [there, 1 / (zoom * k)];
    };
    for (const p of this.parts) {
      const [there, px] = field(p);
      if (!there || !p.lines || !p.breath) continue;
      const seen = Math.max(p.seen.v, p.near.v * 0.5);
      c.fillStyle = c.strokeStyle = inks.cool;
      const traced = p.traced ? clamp01((now - p.traced) / TRACE_MS) : 1;
      c.lineWidth = px;
      c.globalAlpha = there * (0.07 + 0.26 * p.seen.v) * traced;
      c.stroke(p.breath);
      if (traced < 1) c.setLineDash([p.long * smooth(traced), p.long]);
      c.lineWidth = px * 1.1;
      c.globalAlpha = there * (0.4 + 0.5 * seen);
      c.stroke(p.lines);
      c.setLineDash([]);
      c.globalAlpha = there * 0.55 * traced;
      c.beginPath();
      for (const [x, y] of p.free) {
        c.moveTo(x + 1.3 * px, y);
        c.arc(x, y, 1.3 * px, 0, TAU);
      }
      c.fill();
    }

    // from a star to its name, where that stands apart
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineCap = "round";
    if (this.far.v > 0.01) {
      c.lineWidth = 1;
      for (const p of this.parts)
        for (const { star, comes, lit } of p.stars) {
          if (!star.lead || comes) continue;
          const [ax, ay] = through(cam, star.x, star.y);
          const [bx, by] = through(cam, star.lead[0], star.lead[1]);
          const d = Math.hypot(bx - ax, by - ay) || 1;
          const from = (p.part.ring || 6) + 3;
          c.strokeStyle = star.look.tone === "you" ? inks.you : inks.cool;
          c.globalAlpha = this.far.v * p.there.v * lit.v * 0.55;
          c.beginPath();
          c.moveTo(ax + ((bx - ax) * from) / d, ay + ((by - ay) * from) / d);
          c.lineTo(bx, by);
          c.stroke();
        }
    }

    // no line of a figure goes through a star or through the road round it: it ends there, as on a chart of the sky
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = "destination-out";
    c.globalAlpha = 1;
    c.beginPath();
    for (const p of this.parts) {
      if (p.there.v < 0.01) continue;
      const ring = this.ringOf(p, zoom);
      for (const s of p.stars) {
        const [x, y] = through(cam, s.star.x, s.star.y);
        if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
        const r = s.star.look.tone === "over" || !s.star.look.steps || ring < 4 ? 7 : ring + 2.5;
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, TAU);
      }
    }
    c.fill();
    // nor behind a word, as long as the words of the whole sky stand
    if (this.far.v > 0.01) {
      c.setTransform(dpr * cam[0], dpr * cam[1], dpr * cam[2], dpr * cam[3], dpr * cam[4], dpr * cam[5]);
      c.globalAlpha = this.far.v;
      for (const p of this.parts) for (const b of p.part.words) c.fillRect(b.x - 2, b.y, b.w + 4, b.h);
    }
    // behind the lines is the breath of the thing itself, which no word and no star takes a piece out of; and behind
    // all of that the ground. Both are drawn last, the nearest first, each only where nothing is yet.
    c.globalCompositeOperation = "destination-over";
    c.fillStyle = inks.cool;
    for (const p of this.parts) {
      const [there] = field(p);
      if (!there || !p.breath) continue;
      // the thing itself comes with its lines, where those are drawn for the first time
      c.globalAlpha = there * (0.03 + 0.15 * p.seen.v + 0.05 * p.near.v) * (p.traced ? clamp01((now - p.traced) / TRACE_MS) : 1);
      c.fill(p.breath, "evenodd");
    }
    for (let i = this.ground.length - 1; i >= 0; i--) {
      const ground = this.ground[i]!;
      const m = deep(cam, ground.depth);
      const [lx, ly] = [this.lean[0].v * LEANS[i]!, this.lean[1].v * LEANS[i]!];
      c.setTransform(dpr * m[0], dpr * m[1], dpr * m[2], dpr * m[3], dpr * (m[4] + lx), dpr * (m[5] + ly));
      if (i === 0) {
        c.globalAlpha = quiet * this.dusty.v;
        if (this.dust && this.dusty.v > 0) c.drawImage(this.dust, -BEYOND * w, -BEYOND * h, w * (1 + BEYOND * 2), h * (1 + BEYOND * 2));
        continue;
      }
      c.globalAlpha = ground.light * quiet;
      c.fillStyle = i % 2 ? inks.ink : inks.line;
      c.beginPath();
      const half = ground.px / 2;
      for (let k = 0; k < ground.at.length; k += 2) {
        const [x, y] = [ground.at[k]!, ground.at[k + 1]!];
        if (half < 0.7) c.rect(x - half, y - half, ground.px, ground.px);
        else {
          c.moveTo(x + half, y);
          c.arc(x, y, half, 0, TAU);
        }
      }
      c.fill();
    }
    c.globalCompositeOperation = "source-over";

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineCap = "round";
    // from near: from every star to what is said of it
    if (this.lead.v > 0.01) {
      c.lineWidth = 1;
      for (const { id, waits, d } of this.leaders) {
        const at = this.stars.get(id)?.at.v ?? 0;
        c.strokeStyle = waits ? inks.you : inks.cool;
        c.globalAlpha = this.lead.v * Math.min(1, (waits ? 0.5 : 0.26) + at);
        c.beginPath();
        c.moveTo(d[0]!, d[1]!);
        for (let i = 2; i < d.length; i += 2) c.lineTo(d[i]!, d[i + 1]!);
        c.stroke();
      }
    }

    const grown = Math.min(2.1, 1 + (zoom - 1) * 0.3);
    for (const p of this.parts) {
      if (p.there.v < 0.01) continue;
      const ring = this.ringOf(p, zoom);
      for (const s of p.stars) {
        const [x, y] = through(cam, s.star.x, s.star.y);
        if (x < -60 || y < -60 || x > w + 60 || y > h + 60) continue;
        const came = s.comes ? clamp01((now - s.comes) / COMES_MS) : 1;
        if (came <= 0) continue;
        // the one that is talked about goes into the place of its road that is now, and is that from then on
        const talks = this.talked === s.star.id ? 1 - smooth((this.talk.v - 0.7) / 0.3) : 1 - this.talk.v * 0.78;
        const alpha = p.there.v * smooth(came) * s.lit.v * talks;
        if (alpha < 0.01) continue;
        this.star(c, inks, x, y, s, grown * (0.55 + 0.45 * smooth(came)), ring, alpha, now, plain);
      }
    }
    c.restore();
    c.globalAlpha = 1;
  }

  /** How far the roads go round the stars of a constellation at this moment: further from near. */
  private ringOf(p: PartNow, zoom: number): number {
    const far = p.part.ring * Math.min(1.7, 1 + (zoom - 1) * 0.12);
    return far + (p.ringNear - far) * p.near.v;
  }

  private star(c: CanvasRenderingContext2D, inks: Inks, x: number, y: number, s: StarNow, grown: number, ring: number, alpha: number, now: number, plain: boolean): void {
    const { look } = s.star;
    const at = s.at.v;
    const size = grown * (1 + 0.24 * at);
    const { tone } = look;
    // by day the stars are ink, and a light round ink is a blot: there is less of it
    const soft = inks.day ? 0.5 : 1;
    const shines = tone === "you" ? 1 : 0.38 + 0.62 * look.light;

    if (s.greeted) {
      const t = clamp01((now - s.greeted) / GREET_MS);
      c.strokeStyle = tone === "you" ? inks.you : inks.cool;
      c.lineWidth = 1.5;
      c.globalAlpha = alpha * (1 - t) * 0.8;
      c.beginPath();
      c.arc(x, y, Math.max(ring, 8) + 30 * smooth(t), 0, TAU);
      c.stroke();
    }
    if (this.sprites && !plain && tone !== "over") {
      const r = (tone === "you" ? 31 : 10 + 20 * look.light) * size;
      c.globalAlpha = Math.min(1, alpha * soft * (tone === "you" ? 0.95 : 0.14 + 0.8 * look.light * look.light) * (1 + 0.3 * at));
      c.drawImage(this.sprites.glow[tone], x - r, y - r, r * 2, r * 2);
    }
    if (this.sprites && look.rays) {
      const r = (tone === "you" ? 26 : 11 + 11 * look.light) * size;
      c.globalAlpha = alpha * (tone === "you" ? 0.95 : 0.8);
      c.drawImage(this.sprites.rays[tone], x - r, y - r, r * 2, r * 2);
      if (look.rays === 8) {
        const small = r * 0.56;
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI / 4);
        c.globalAlpha = alpha * 0.8;
        c.drawImage(this.sprites.rays[tone], -small, -small, small * 2, small * 2);
        c.restore();
      }
    }
    const costs = this.costs.v;
    if (ring >= 4 && costs < 1) this.road(c, inks, x, y, ring, look, alpha * (1 - costs) * (tone === "you" ? 1 : 0.5 + 0.5 * shines), at);
    if (ring >= 4 && look.money) this.spent(c, inks, x, y, ring, look.money, alpha, costs, at);
    c.globalAlpha = alpha * (tone === "over" ? 0.85 : Math.min(1, shines + 0.3 * at));
    c.fillStyle = tone === "you" ? inks.you : tone === "over" ? inks.cool : inks.hot;
    c.beginPath();
    c.arc(x, y, look.core * size, 0, TAU);
    c.fill();
  }

  /** What a project cost this month, round its star: as far round as its limit is gone, and dotted where there is none.
   *  Among the roads only one that is near its limit is marked, by a thin amber line outside its road. */
  private spent(c: CanvasRenderingContext2D, inks: Inks, x: number, y: number, r: number, { share, near }: Money, alpha: number, costs: number, at: number): void {
    const from = -Math.PI / 2;
    const arc = (radius: number, to: number, a: number, wide: number) => {
      c.globalAlpha = alpha * a;
      c.lineWidth = wide;
      c.beginPath();
      c.arc(x, y, radius, from, from + TAU * to);
      c.stroke();
    };
    if (near && costs < 1) {
      c.strokeStyle = inks.you;
      arc(r + 3.5, share!, 0.9 * (1 - costs), 1.2);
    }
    if (costs <= 0) return;
    c.strokeStyle = inks.cool;
    if (share === null) {
      c.setLineDash([1.5, 3.6]);
      arc(r, 1, 0.7 * costs, 1.4);
      c.setLineDash([]);
      return;
    }
    arc(r, 1, (0.3 + 0.2 * at) * costs, 1);
    c.strokeStyle = near ? inks.you : inks.hot;
    if (share > 0) arc(r, share, costs, 2.8);
  }

  /** The road of a project, round its star: from the top and round with the clock. What is walked is drawn bright, and
   *  what is ahead is hardly there. From near each step is a piece of its own, and the place that is now a bead on it. */
  private road(c: CanvasRenderingContext2D, inks: Inks, x: number, y: number, r: number, look: Look, alpha: number, at: number): void {
    const { tone, steps, done, now } = look;
    const near = smooth((r - 11) / 5);
    c.strokeStyle = inks.cool;
    if (tone === "over") {
      // it is over: the road is closed, and small
      c.lineWidth = 1;
      c.globalAlpha = alpha * (0.7 + 0.3 * at);
      c.beginPath();
      c.arc(x, y, 4.4 + 3 * near, 0, TAU);
      c.stroke();
      return;
    }
    if (!steps) return;
    const gap = (near * 5) / r;
    const from = -Math.PI / 2;
    const piece = (i: number, a: number, wide: number, dash: boolean) => {
      c.globalAlpha = alpha * a;
      c.lineWidth = wide;
      if (dash) c.setLineDash([1.5, 3.6]);
      c.beginPath();
      c.arc(x, y, r, from + (TAU * i) / steps + gap / 2, from + (TAU * (i + 1)) / steps - gap / 2);
      c.stroke();
      if (dash) c.setLineDash([]);
    };
    for (let i = Math.min(done, steps); i < steps; i++) {
      if (i === now && near > 0.5) piece(i, 0.8, 1.7, true);
      else piece(i, 0.2 + 0.18 * near + 0.2 * at, 1, false);
    }
    c.strokeStyle = at > 0.5 ? inks.hot : inks.cool;
    for (let i = 0; i < Math.min(done, steps); i++) piece(i, 0.92, 1.7 + 0.5 * near, false);
    if (now < 0 || near < 0.05) return;
    const a = from + (TAU * (now + 0.5)) / steps;
    const [bx, by] = [x + r * Math.cos(a), y + r * Math.sin(a)];
    const bead = (2.4 + (tone === "you" ? 0.8 : 0)) * near;
    c.globalAlpha = alpha;
    // the ground shows round it, so that it is a bead and not a thickening of the line
    c.fillStyle = inks.bg;
    c.beginPath();
    c.arc(bx, by, bead + 1.6, 0, TAU);
    c.fill();
    c.fillStyle = tone === "you" ? inks.you : inks.hot;
    c.beginPath();
    c.arc(bx, by, bead, 0, TAU);
    c.fill();
  }
}
