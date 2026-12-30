// The side of the stage that needs a graphics card (ADR 0113): the painter, the beings, and who of them stands
// there. A card can be missing, it can drop out after sleep or with a new driver, and a being can break. Then she is
// not there, `have` says why, and everything else goes on. When the card comes back, so does she.

import { lightFor, placeFor } from "../../athenas/known";
import { standOf, troubled } from "../../athenas/shelf";
import { isBuiltIn } from "../forms";
import type { AthenaForm, Box, Light, Part, PictureOf, Sheet, StageGoals, VoiceNow } from "../types";
import { type Body, beingsFor } from "./beings";
import { rowPitch, toWorld, type View } from "./camera";
import { Cast, kindOf, type Part as Role } from "./cast";
import type { Gl } from "./card";
import { COLOURS } from "./colours";
import type { Gaze } from "./gaze";
import { type Layer, type Lying, Painter } from "./painter";
import { lyingOf, lyingThrough } from "./places";
import { keyWord } from "./relief-word";
import { Reliefs, sheetOf } from "./reliefs";
import type { Moment } from "./signals";
import type { Speech } from "./speech";
import { clamp, ease } from "./springs";

/** What the stage knows about this moment. Lengths are px of the page. */
export interface Now {
  s: Readonly<StageGoals>;
  /** Where `show` is going. */
  aim: number;
  parts: Readonly<Record<Part, number>>;
  view: View;
  gaze: Gaze;
  speech: Speech;
  voice: VoiceNow | null;
  you: number;
  /** Where the pointer is, and how strongly it bends the lines. */
  pointer: readonly [number, number, number];
  words: Box;
  string: number;
  goal: number;
  detail: number;
}

/** Ms a picture in the lines may take of every picture of the screen until it is worked out. */
const RELIEF_MS = 6;
/** Ms after which nobody saw her for a while: she is where she should be by now. */
const GAP_MS = 300;
/** So much of the ground steps back where she stands. */
const STEPS_BACK = 0.66;
/** Ms a card that dropped out gets to come back while somebody waits for her. */
const PATIENCE_MS = 8000;
/** A window that is closed gives its card back, unless the same one is opened again at once. A card that is gone
 *  hands out nothing, not even the way to have it again: that is kept for whoever opens the window later. */
const FAREWELL_MS = 1500;
interface Farewell {
  timer: ReturnType<typeof setTimeout>;
  way: WEBGL_lose_context | null;
}
const farewells = new WeakMap<HTMLCanvasElement, Farewell>();

const HOW: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" };
const NO_CARD = "this window cannot draw her";

export class Theatre {
  readonly cast: Cast<Body>;
  private readonly calm: boolean;
  private readonly gl: Gl | null;
  private readonly way: WEBGL_lose_context | null;
  private painter: Painter | null = null;
  private maker: ReturnType<typeof beingsFor> | null = null;
  private readonly reliefs = new Reliefs();
  private relief: Sheet | null = null;
  /** The picture in the lines is there: it does not jump up when it was worked out late. */
  private risen = 0;
  private size_ = { width: 1, height: 1, ratio: 1 };
  private string = 0;
  private near = 1;
  /** She is seen through a round window as large as all that is drawn. */
  through = false;
  /** Which row of her picture lies on the line, and which row of the ground lies under it. */
  private foot = 0;
  private row = 0;
  /** The rows have come to rest. */
  private laid = false;
  /** What she leaves of the oval and of the ground. */
  private left = { oval: 1, field: 1 };
  private time = 0;
  /** When it was painted last; 0 when what was there is lost. */
  private painted = 0;
  /** Something changed at once that nobody has seen yet. */
  private stale = true;
  private waiting: (() => void)[] = [];
  private closed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    { light, calm }: { light: Light; calm: boolean },
  ) {
    this.calm = calm;
    this.cast = new Cast<Body>(
      {
        fetch: (form, kind) => this.maker?.fetch(form, kind) ?? Promise.resolve(),
        load: (form, kind) => this.maker?.load(form, kind) ?? Promise.reject(new Error(NO_CARD)),
      },
      light,
      (form, e) => this.left_(form, e),
    );
    const farewell = farewells.get(canvas);
    clearTimeout(farewell?.timer);
    farewells.delete(canvas);
    this.show(false);
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.found);
    this.gl = canvas.getContext("webgl2", HOW);
    this.way = this.gl?.getExtension("WEBGL_lose_context") ?? farewell?.way ?? null;
    if (this.gl?.isContextLost()) this.way?.restoreContext();
    else if (this.gl) this.build(this.gl);
  }

  private build(gl: Gl): void {
    try {
      this.painter = new Painter(gl, this.cast.light);
      this.maker = beingsFor(this.painter.card);
    } catch (e) {
      this.fail(e);
    }
  }

  /** Drawing itself broke. She is gone, the page goes on. */
  private fail(e: unknown): void {
    console.warn("the stage cannot be drawn:", e);
    this.drop();
  }
  private drop(): void {
    this.cast.lost();
    this.maker?.close();
    this.painter?.free();
    this.maker = this.painter = null;
    this.painted = 0;
    this.show(false);
  }
  private show(on: boolean): void {
    this.canvas.style.visibility = on ? "" : "hidden";
  }

  private readonly lost = (e: Event): void => {
    e.preventDefault();
    this.wanted = this.cast.lost();
    this.drop();
  };
  private wanted: AthenaForm | null = null;
  private readonly found = (): void => {
    if (!this.gl) return;
    this.build(this.gl);
    this.reliefs.again();
    if (this.relief) this.reliefs.ask(this.relief);
    for (const go of this.waiting.splice(0)) go();
    const who = this.wanted;
    this.wanted = null;
    if (!who) return;
    const back = () => this.wear(who, 0);
    const { light } = this.cast;
    if (lightFor(who, light) === light) back();
    // she has no form for this light: she is asked for in the one she has, and then stands in a window of it
    else this.have(who).then(back, () => {});
  };

  /** There is a graphics card to draw with. */
  get card(): boolean {
    return this.painter !== null;
  }
  get soft(): boolean {
    return this.painter?.card.soft ?? false;
  }

  fetch(form: AthenaForm, light?: Light): Promise<void> {
    return this.cast.fetch(form, lightFor(form, light ?? this.cast.light));
  }
  async have(form: AthenaForm, light?: Light): Promise<void> {
    if (!this.painter && this.gl?.isContextLost()) {
      await Promise.race([new Promise<void>((go) => this.waiting.push(go)), new Promise<void>((go) => setTimeout(go, PATIENCE_MS))]);
    }
    if (!this.painter) throw new Error(NO_CARD);
    try {
      await this.cast.have(form, lightFor(form, light ?? this.cast.light));
      this.instead.delete(form);
    } catch (e) {
      const { who } = standOf(form);
      // whoever stands there stays, and whoever asked hears why
      if (who === form || this.cast.form !== null) throw e;
      await this.cast.have(who, light);
      this.instead.set(form, who);
    }
  }
  /** Nobody stood there, and she who was asked for could not be had: this one comes in her place, so that a stage is
   *  never empty because of a package (ADR 0192). */
  private readonly instead = new Map<AthenaForm, AthenaForm>();

  wear(form: AthenaForm, show: number): void {
    this.cast.wear(this.instead.get(form) ?? form, { show, calm: this.calm });
  }

  /** She broke while she stood there. One of the fourteen leaves the page without her; for a package the other one
   *  comes. */
  private left_(form: AthenaForm, e: Error): void {
    console.warn(`${form} left the stage:`, e);
    if (isBuiltIn(form) || this.gl?.isContextLost()) return;
    troubled(form, "broken");
    if (this.cast.form !== null) return;
    this.have(form).then(
      () => this.wear(form, 0),
      () => {},
    );
  }

  light(light: Light, now: boolean): void {
    this.cast.relight(light, now);
    this.painter?.light(light, now);
    this.stale = true;
  }
  opened(show: number): number {
    return this.cast.opened(show);
  }

  picture(of: PictureOf, wish: string): void {
    this.engrave(sheetOf(of, keyWord(wish)));
  }
  engrave(sheet: Sheet): void {
    if (this.relief?.key === sheet.key) return;
    this.relief = sheet;
    this.reliefs.ask(sheet);
    this.risen = 0;
  }
  /** A picture is still being worked out, or on its way up. */
  get drawing(): boolean {
    return this.reliefs.busy || (this.relief !== null && this.risen < 1);
  }
  /** How wide the picture in the lines is for its height. */
  get aspect(): number {
    return this.painter?.reliefAspect ?? 1.6;
  }

  size(width: number, height: number, ratio: number): void {
    this.size_ = { width, height, ratio };
    this.stale = true;
  }

  /** Where her picture lies on the page. */
  lying(form: AthenaForm, view: View, hx: number, breath: number): Lying {
    const body = this.through && this.cast.person?.form === form ? this.cast.person.body : null;
    if (body) return lyingThrough(body.sign, view, breath);
    const place = placeFor(form);
    return lyingOf(place, view, hx, breath, this.string, this.foot || place.line?.night || 0, this.near);
  }

  /** Nobody is there, nothing changes by itself, and the ground lies as it should around the string at this height. */
  restsAt(string: number): boolean {
    const { painter, cast, left } = this;
    if (!painter) return true;
    if (this.stale || cast.person || cast.turning || !painter.resting || this.risen < 1) return false;
    return left.oval > 0.998 && left.field > 0.998 && this.laid && Math.abs(string - this.string) < 0.05;
  }

  paint(dt: number, now: Now): void {
    const { painter, cast } = this;
    this.time += dt;
    this.string = now.string;
    this.near = now.s.near;
    const roles = cast.move(dt, { show: now.s.show, calm: this.calm });
    if (!painter?.ready) return;
    try {
      this.fit();
      this.ground(dt, now, painter);
      const layers = now.s.show > 0.003 ? roles.map((r) => this.layer(dt, now, r, painter)) : [];
      painter.move(dt, !!cast.person);
      painter.paint({
        s: { ...now.s, rel: now.s.rel * this.risen },
        view: now.view,
        ratio: this.size_.ratio,
        row: this.row,
        string: now.string,
        heard: now.speech.history,
        mouth: now.gaze.mouth(now.s.hx),
        pointer: [...toWorld(now.view, now.pointer[0], now.pointer[1]), now.pointer[2]],
        ...this.left,
        words: now.words,
        opened: cast.opened(now.s.show),
        inside: cast.before,
        time: this.time,
        layers,
      });
      if (!this.painted) this.show(true);
      this.painted = performance.now();
      this.stale = false;
    } catch (e) {
      this.fail(e);
    }
  }

  /** The canvas takes its new size only when it is painted at once: an empty one is black. */
  private fit(): void {
    const { width, height, ratio } = this.size_;
    const [w, h] = [Math.max(2, Math.round(width * ratio)), Math.max(2, Math.round(height * ratio))];
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** What changes slowly in the ground: the row under the string, the picture, and what she leaves of the oval. */
  private ground(dt: number, now: Now, painter: Painter): void {
    const { ratio } = this.size_;
    const pitch = rowPitch(now.view.height, ratio);
    const goal = Math.floor(now.goal * ratio) + 0.5;
    // the nearest row goes there, so all of them move by half their distance at most
    const way = goal - this.row - Math.round((goal - this.row) / pitch) * pitch;
    this.laid = Math.abs(way) < 0.02 || !this.painted;
    this.row = this.laid ? goal : this.row + way * ease(4, dt);
    const done = this.reliefs.move(RELIEF_MS);
    if (done) painter.picture(done);
    if (!this.reliefs.busy) this.risen = Math.min(1, this.risen + dt * 2.5);
    const { form, person } = this.cast;
    const place = form ? placeFor(form) : null;
    const show = Math.min(1, now.s.show);
    const oval = place?.circle && person?.body ? 1 - Math.min(1, person.body.waking.wake * 4) * Math.min(1, show * 2) : 1;
    const near = ease(this.cast.turning ? 5 : 20, dt);
    this.left.oval += (oval - this.left.oval) * near;
    this.left.field += ((place && show > 0.003 ? 1 - STEPS_BACK * show : 1) - this.left.field) * near;
    if (!place?.line) return;
    this.foot += (place.line[this.cast.light] - this.foot) * (this.foot ? ease(4, dt) : 1);
  }

  private layer(dt: number, now: Now, role: Role<Body>, painter: Painter): Layer {
    const { person, body, share, change, quiet } = role;
    const { form, apart } = person;
    const { ratio } = this.size_;
    const place = placeFor(form);
    const lying = this.lying(form, now.view, now.s.hx, now.gaze.breath).map((v) => v * ratio) as unknown as Lying;
    const words = now.s.veil > 0.05 ? this.wordsOn(now.words) : null;
    const layer: Layer = {
      at: lying,
      size: body.size,
      line: place.line && !this.through ? now.string * ratio : null,
      gain: body.kind === "day" && !body.one ? 1 : place.gain,
      alpha: 0,
      paint: ({ surface, at, line }) => this.dare(role, layer, () => body.paint(surface, at, line, ratio)),
    };
    const gap = this.painted > 0 && performance.now() - this.painted > GAP_MS;
    const colours = this.coloursOf(apart, painter);
    this.dare(role, layer, () => {
      body.step(
        this.moment(dt, now, {
          quiet,
          lying,
          colours,
          light: body.lightOf(apart ? this.cast.before : this.cast.light),
          leaving: !body.one && !apart && body.kind !== kindOf(this.cast.light),
        }),
        { show: now.s.show, goal: now.aim, stir: now.s.stir, change, calm: this.calm },
        gap,
        words,
        { lying, width: this.canvas.width, ratio },
      );
      layer.alpha = clamp((now.s.show - 0.003) / 0.17) * share * body.waking.light;
    });
    return layer;
  }

  /** Whatever breaks in a being ends her entrance, not the page. */
  private dare({ person }: Role<Body>, layer: Layer, act: () => void): void {
    try {
      act();
    } catch (e) {
      layer.alpha = 0;
      this.cast.fell(person, e instanceof Error ? e : new Error(String(e)));
    }
  }

  private wordsOn(b: Box): Box {
    const { ratio: r } = this.size_;
    return { left: b.left * r, top: b.top * r, right: b.right * r, bottom: b.bottom * r };
  }

  /** In a window of her own light she has that light's colours. */
  private coloursOf(apart: boolean, painter: Painter): Pick<Moment["colours"], "bg" | "cool" | "hot"> {
    if (!apart) return { bg: painter.tint.ground, cool: painter.tint.cool, hot: painter.tint.tip };
    const { ground, being } = COLOURS[this.cast.before];
    return { bg: ground.ground, cool: being.cool, hot: ground.tip };
  }

  private moment(
    dt: number,
    now: Now,
    more: { quiet: boolean; lying: Lying; colours: Pick<Moment["colours"], "bg" | "cool" | "hot">; light: Light; leaving: boolean },
  ): Moment {
    const { gaze, speech, s } = now;
    const [x, y, k] = more.lying;
    const { ratio } = this.size_;
    return {
      dt,
      yaw: gaze.yaw.at,
      pitch: gaze.down,
      roll: gaze.roll.at,
      eyes: gaze.eyes,
      lid: s.lid,
      blink: gaze.blink,
      brow: s.brow,
      nodding: gaze.nodding,
      shape: speech.shape,
      talking: speech.talking && !more.quiet,
      loud: more.quiet ? 0 : speech.level,
      beat: speech.beat,
      heard: speech.history,
      wave: now.voice?.wave ?? null,
      you: now.you,
      think: s.think,
      parts: now.parts,
      touch: [(now.pointer[0] * ratio - x) / k, (now.pointer[1] * ratio - y) / k, now.pointer[2]],
      light: more.light,
      colours: { ...more.colours, you: COLOURS[more.light].being.you },
      leaving: more.leaving,
      calm: this.calm,
      detail: now.detail,
    };
  }

  free(): void {
    if (this.closed) return;
    this.closed = true;
    const { canvas, way } = this;
    canvas.removeEventListener("webglcontextlost", this.lost);
    canvas.removeEventListener("webglcontextrestored", this.found);
    this.cast.free();
    this.maker?.close();
    this.painter?.free();
    this.painter = this.maker = null;
    for (const go of this.waiting.splice(0)) go();
    // an empty canvas is black, also over a page that is white
    this.show(false);
    canvas.width = canvas.height = 1;
    const leave = () => {
      // unless somebody asks for it in this moment, the browser never gives it back
      canvas.addEventListener("webglcontextlost", (e) => e.preventDefault(), { once: true });
      way?.loseContext();
    };
    farewells.set(canvas, { way, timer: setTimeout(leave, FAREWELL_MS) });
  }
}
