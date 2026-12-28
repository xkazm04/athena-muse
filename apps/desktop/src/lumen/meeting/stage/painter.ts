// Paints one picture of the stage (ADR 0113): the ground of lines with the oval, then whoever stands there,
// then the light that spills over, then the screen. It is told everything in numbers and decides nothing.

import type { Box, Light, StageGoals } from "../types";
import { EYES, OVAL, rowPitch, toWorld, type View } from "./camera";
import { Card, type Gl, type Program, type Surface } from "./card";
import { COLOURS, type Rgb } from "./colours";
import type { Relief } from "./reliefs";
import { FINISH, GROUND, LAY, SPILL } from "./shaders";
import { clamp, ease } from "./springs";

/** Where a picture lies on what is drawn: its left top corner, and px for one of its points. */
export type Lying = readonly [x: number, y: number, k: number];

/** Somebody on the stage. */
export interface Layer {
  /** Draws her, alone, into the surface that is bound. */
  paint(into: { surface: Surface; at: Lying; line: number }): void;
  at: Lying;
  size: readonly [width: number, height: number];
  /** She ends below the neck; a form that stands on the line does not, and has the line's row instead. */
  line: number | null;
  gain: number;
  alpha: number;
}

export interface Picture {
  s: Readonly<StageGoals>;
  view: View;
  ratio: number;
  /** The row of the ground that lies under the string: px of what is drawn, from the top. */
  row: number;
  /** The string's height on the page. */
  string: number;
  /** Her voice, travelling: forty steps, the newest first. */
  heard: Float32Array;
  mouth: readonly [number, number];
  /** Where the pointer is in her world, and how strongly it bends the lines. */
  pointer: readonly [number, number, number];
  /** How much of the oval and of the ground is left when she brings a circle of her own. */
  oval: number;
  field: number;
  words: Box;
  /** The window of another light, 0 closed, 1 open. */
  opened: number;
  /** Which light it is that one sees there. */
  inside: Light;
  time: number;
  layers: readonly Layer[];
}

/** The light goes from one to the other at this rate when nobody asks for it at once. */
const TURN = 3.2;
/** How bright a point must be before it spills: a drawing spills sooner than somebody made of light. */
const SPILLS = { drawing: 0.22, being: 0.66 };
/** Where the light on a picture comes from: x to the right, y up, z towards the person. */
const LIGHTS = { above: [-0.55, 0.55, 0.72], before: [-0.5, -0.42, 0.72] } as const;

type Tint = { [K in "ground" | "line" | "low" | "high" | "yoursLow" | "yoursHigh" | "oval" | "tip" | "cool"]: [number, number, number] } & {
  paper: 0 | 1;
  glow: number;
  field: number;
  corners: number;
};

function tintOf(light: Light): Tint {
  const { ground: g, being } = COLOURS[light];
  const c = (rgb: Rgb): [number, number, number] => [...rgb];
  return {
    ground: c(g.ground),
    line: c(g.line),
    low: c(g.low),
    high: c(g.high),
    yoursLow: c(g.yoursLow),
    yoursHigh: c(g.yoursHigh),
    oval: c(g.oval),
    tip: c(g.tip),
    cool: c(being.cool),
    paper: g.paper,
    glow: g.glow,
    field: g.field,
    corners: g.corners,
  };
}

export class Painter {
  readonly card: Card;
  /** The colours the stage has right now, on their way from one light to the next. */
  readonly tint: Tint;
  private readonly ground: Program;
  private readonly lay: Program;
  private readonly spill: Program;
  private readonly finish: Program;
  private readonly relief: WebGLTexture;
  private aspect = 1.6;
  private before = false;
  private goal: Tint;
  private scene: Surface | null = null;
  private her: Surface | null = null;
  private near: [Surface, Surface] | null = null;
  private far: [Surface, Surface] | null = null;
  private least = SPILLS.drawing;

  constructor(gl: Gl, light: Light) {
    this.card = new Card(gl);
    this.ground = this.card.program(GROUND, "the ground");
    this.lay = this.card.program(LAY, "her on the ground");
    this.spill = this.card.program(SPILL, "the light that spills");
    this.finish = this.card.program(FINISH, "the last step");
    this.relief = this.card.numbers();
    this.tint = tintOf(light);
    this.goal = tintOf(light);
  }

  get ready(): boolean {
    return this.card.ready;
  }

  light(light: Light, now: boolean): void {
    this.goal = tintOf(light);
    this.tint.paper = this.goal.paper;
    if (now) Object.assign(this.tint, tintOf(light));
  }

  picture(r: Relief): void {
    this.aspect = r.width / r.height;
    this.before = r.before;
    this.card.fill(this.relief, r.width, r.height, r.points);
  }
  /** How wide a picture is for its height. */
  get reliefAspect(): number {
    return this.aspect;
  }

  /** Its colours have arrived. */
  get resting(): boolean {
    const { tint, goal } = this;
    return (["ground", "line", "oval", "high"] as const).every((k) => tint[k].every((v, i) => Math.abs(v - goal[k][i]!) < 0.002));
  }

  move(dt: number, somebody: boolean): void {
    const { tint, goal } = this;
    const near = ease(TURN, dt);
    for (const k of ["ground", "line", "low", "high", "yoursLow", "yoursHigh", "oval", "tip", "cool"] as const) {
      for (const i of [0, 1, 2] as const) tint[k][i] += (goal[k][i] - tint[k][i]) * near;
    }
    for (const k of ["glow", "field", "corners"] as const) tint[k] += (goal[k] - tint[k]) * near;
    this.least += ((somebody ? SPILLS.being : SPILLS.drawing) - this.least) * ease(2, dt);
  }

  private surfaces(width: number, height: number): Surface {
    if (this.scene?.width === width && this.scene.height === height) return this.scene;
    const { card } = this;
    for (const s of [this.scene, this.her, ...(this.near ?? []), ...(this.far ?? [])]) card.drop(s);
    const small = (by: number): [Surface, Surface] => {
      const [w, h] = [Math.max(1, width >> by), Math.max(1, height >> by)];
      return [card.surface(w, h), card.surface(w, h)];
    };
    this.her = card.surface(width, height, { deep: true, smooth: false });
    this.near = small(2);
    this.far = small(4);
    return (this.scene = card.surface(width, height));
  }

  paint(p: Picture): void {
    const { card } = this;
    const width = card.gl.drawingBufferWidth;
    const height = card.gl.drawingBufferHeight;
    const scene = this.surfaces(width, height);
    const unit = p.view.unit * p.ratio;
    const common = { res: [width, height], cam: [p.view.x, p.view.y], unit };
    const picture = this.pictureAt(p);
    const oval = this.ovalAt(p);
    card.clean();
    card.onto(scene);
    this.paintGround(p, common, oval, picture);
    for (const l of p.layers) if (l.alpha > 0.002) this.paintLayer(p, l, scene, { ...common, picture });
    card.clean();
    const shines = this.tint.paper < 0.5;
    if (shines) this.paintSpill(scene);
    this.paintScreen(p, scene, shines);
  }

  private ovalAt({ s }: Picture): readonly [number, number, number, number] {
    return [s.hx, EYES, OVAL.rx * s.ringR, OVAL.ry * s.ringR];
  }
  private pictureAt({ s, view }: Picture): readonly [number, number, number, number] {
    const [x, y] = toWorld(view, s.rx * view.width, s.ry * view.height);
    const half = (s.rh * view.height) / 2 / view.unit;
    return [x, y, half * this.aspect, half];
  }
  /** The window lies just inside the oval. */
  private windowAt(p: Picture): readonly [number, number, number, number] {
    const [x, y, rx, ry] = this.ovalAt(p);
    const inside = 0.62 + 1.2 / p.view.unit;
    return p.opened > 0 ? [x, y, rx - inside, (ry - inside) * Math.max(0.002, p.opened)] : [0, 0, 0, 0];
  }

  private paintGround(p: Picture, common: Record<string, number | readonly number[]>, oval: readonly number[], picture: readonly number[]): void {
    const { s, view, ratio } = p;
    const { tint } = this;
    const [left, top] = toWorld(view, p.words.left, p.words.top);
    const [right, bottom] = toWorld(view, p.words.right, p.words.bottom);
    const other = COLOURS[p.inside].ground;
    // light on the dark is added; ink on the paper of the other window takes away from it
    const otherLine = tint.paper ? other.line : other.line.map((v, i) => v - other.ground[i]!);
    this.ground.use({
      ...common,
      pitch: rowPitch(view.height, ratio),
      row: view.height * ratio - p.row,
      heard: p.heard,
      pointer: p.pointer,
      mouth: p.mouth,
      paper: tint.paper,
      bg: tint.ground,
      line: tint.line,
      low: tint.low,
      high: tint.high,
      yoursLow: tint.yoursLow,
      yoursHigh: tint.yoursHigh,
      ovalColour: tint.oval,
      tipColour: tint.tip,
      thick: [COLOURS[tint.paper ? "day" : "night"].ground.thin, COLOURS[tint.paper ? "day" : "night"].ground.thick],
      fan: s.fan,
      eyes: EYES,
      field: s.field * tint.field * p.field,
      below: s.below,
      stringY: toWorld(view, 0, p.string)[1],
      oval,
      ovalShows: s.ringA * p.oval,
      ovalWidth: s.ringW * ratio,
      ovalDone: s.prog,
      asMark: clamp((s.ringW - 3) / 4),
      crest: s.crest * p.oval,
      relief: this.relief,
      // on paper it is the shade that is drawn, so there the light always comes from above
      from: this.before && tint.paper < 0.5 ? LIGHTS.before : LIGHTS.above,
      picture,
      rise: s.rel,
      sun: s.sun,
      made: s.made,
      words: [(left + right) / 2, (top + bottom) / 2, Math.abs(right - left) / 2, Math.abs(top - bottom) / 2],
      veil: s.veil,
      opened: p.opened,
      otherBg: other.ground,
      otherLine,
    });
    this.card.cover();
  }

  private paintLayer(p: Picture, l: Layer, scene: Surface, common: Record<string, number | readonly number[]>): void {
    const { card } = this;
    const { gl } = card;
    const { s, view, ratio } = p;
    const her = this.her!;
    card.clean();
    card.onto(her);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    l.paint({ surface: her, at: l.at, line: l.line ?? -1 });
    card.clean();
    card.onto(scene);
    gl.enable(gl.BLEND);
    const { words: w } = p;
    this.lay.use({
      ...common,
      her: her.texture,
      frame: [l.at[0], l.at[1], l.size[0] * l.at[2], l.size[1] * l.at[2]],
      cut: [toWorld(view, 0, s.cutA * view.height)[1], toWorld(view, 0, s.cutB * view.height)[1]],
      bust: l.line === null ? 1 : 0,
      gain: l.gain,
      alpha: l.alpha,
      window_: this.windowAt(p),
      open: l.line === null ? 0 : clamp(s.rel),
      words: [w.left * ratio, scene.height - w.bottom * ratio, w.right * ratio, scene.height - w.top * ratio],
      veil: s.veil,
      ratio,
    });
    card.cover();
  }

  private paintSpill(scene: Surface): void {
    const [near, nearer] = this.near!;
    const [far, further] = this.far!;
    const step = (from: Surface, to: Surface, way: readonly [number, number], least = 0) => {
      this.card.onto(to);
      this.spill.use({ from: from.texture, res: [to.width, to.height], way, least });
      this.card.cover();
    };
    step(scene, near, [2.2 / scene.width, 0], this.least);
    step(near, nearer, [0, 1.15 / nearer.height]);
    step(nearer, far, [1.4 / nearer.width, 0]);
    step(far, further, [0, 1.3 / further.height]);
  }

  private paintScreen(p: Picture, scene: Surface, shines: boolean): void {
    const { tint } = this;
    this.card.onto(null, scene.width, scene.height);
    this.finish.use({
      stage: scene.texture,
      near: this.near![1].texture,
      far: this.far![1].texture,
      res: [scene.width, scene.height],
      paper: tint.paper,
      // paper does not shine, not even at night
      spill: shines ? tint.glow * (1 - p.opened) : 0,
      corners: tint.corners,
      time: p.time,
      bg: tint.ground,
    });
    this.card.cover();
    this.card.gl.activeTexture(this.card.gl.TEXTURE0);
  }

  free(): void {
    this.card.free();
  }
}
