// The stage of the first meeting (ADR 0113): her, the oval around her, and the lines she comes out of. This file
// keeps the numbers and says where things are; who stands there is decided in cast.ts and painted by painter.ts.
// The numbers go on without a graphics card, so the labels, the twin and the words keep their places when nothing
// can be drawn: then only she is missing.

import { placeFor } from "../../athenas/known";
import type { Anchor, Box, Light, Point, SleepPose, Stage, StageGoals, StageKey, VoiceNow } from "../types";
import { EYES, ovalOf, toPage, toWorld, unitOf, type View, viewOf } from "./camera";
import { Gaze } from "./gaze";
import { isMove, NUMBERS } from "./numbers";
import { Parts } from "./parts";
import { asleep, EYE_LINE, onHer } from "./places";
import { Speech } from "./speech";
import { ease, Springs } from "./springs";
import { Theatre } from "./theatre";

/** What the scene tells the stage with every picture. */
export interface StageNow {
  voice: VoiceNow | null;
  /** How loud the person is who speaks to her, 0 to 1. */
  you: number;
  /** Px from the top: where the string is, and where it is going to. */
  string: number;
  goal: number;
}

/** The stage as the scene drives it. */
export interface DrawnStage extends Stage {
  /** `ratio`: how many pixels are drawn for one pixel of the page. */
  size(width: number, height: number, ratio: number): void;
  /** How much is left out on a slow machine: 0 nothing, 1 some, 2 all that can be. */
  detail: number;
  /** There is a graphics card to draw her with; without one nobody can be had. */
  readonly card: boolean;
  /** Nothing but the processor draws here. */
  readonly soft: boolean;
  /** Nothing on it moves: it need not be drawn again. */
  readonly resting: boolean;
  /** A picture for the lines is still being worked out, or on its way up. */
  readonly drawing: boolean;
  /** The light of the window she stands in, while that is another than the page's. */
  readonly pane: Light | null;
  /** Her words as they lie there now; null when none do. */
  readonly wordsAt: Box | null;
  /** The numbers go on. */
  move(dt: number, now: StageNow): void;
  /** `dt`: seconds since it was painted last. */
  paint(dt: number, now: StageNow): void;
  dispose(): void;
}

export interface StageHow {
  light: Light;
  calm: boolean;
  /** The light has changed: whatever else is drawn stands in it, too. */
  lit?: (light: Light) => void;
}

const NOWHERE: Box = { left: 0, top: 0, right: 0, bottom: 0 };

export function createStage(canvas: HTMLCanvasElement, how: StageHow): DrawnStage {
  const { calm } = how;
  const numbers = new Springs<StageKey>(NUMBERS);
  const parts = new Parts(calm);
  const gaze = new Gaze(calm);
  const speech = new Speech();
  const theatre = new Theatre(canvas, how);
  let [width, height] = [1280, 720];
  let string = 0;
  let looking: "you" | "pointer" | Point = "you";
  const pointer = { x: 0, y: 0, asked: 0, on: 0 };
  const words: { there: boolean; goal: Box; at: Box } = { there: false, goal: NOWHERE, at: NOWHERE };

  const view = (): View => viewOf(numbers.values(), width, height);

  /** The words' box follows the words, except where nobody sees it. */
  function follow(dt: number): void {
    const near = numbers.now("veil") < 0.03 || calm ? 1 : ease(12, dt);
    const go = (k: keyof Box) => words.at[k] + (words.goal[k] - words.at[k]) * near;
    words.at = { left: go("left"), top: go("top"), right: go("right"), bottom: go("bottom") };
  }

  const stage: DrawnStage = {
    to(goals, speed) {
      if (!calm) return numbers.to(goals, speed);
      // asked for less movement, she is there without the way there; only what fades still takes its time
      const all = Object.entries(goals) as [StageKey, number][];
      numbers.jump(Object.fromEntries(all.filter(([k]) => isMove(k))) as Partial<StageGoals>);
      numbers.to(Object.fromEntries(all.filter(([k]) => !isMove(k))) as Partial<StageGoals>, speed);
    },
    jump: (goals) => numbers.jump(goals),
    now: (key) => numbers.now(key),

    set: (part, on, now) => parts.set(part, on, now),
    all: (on, now) => parts.all(on, now),
    rise: (on) => parts.rise(on),

    look(at) {
      looking = at;
      gaze.turned();
    },
    pointer(x, y, strength) {
      Object.assign(pointer, { x, y, asked: strength });
    },
    nod: (strength = 1) => gaze.nod(strength),

    get form() {
      return theatre.cast.form;
    },
    get awake() {
      return theatre.cast.person?.body?.waking.wake ?? 0;
    },
    get turning() {
      return theatre.cast.turning;
    },
    get turned() {
      return theatre.cast.turned;
    },
    fetch: (form, light) => theatre.fetch(form, light),
    have: (form, light) => theatre.have(form, light),
    wear: (form) => theatre.wear(form, numbers.now("show")),
    keep: (...forms) => theatre.cast.keep(forms),
    sleep(): SleepPose {
      const form = theatre.cast.form;
      if (!form) return {};
      const pose = asleep(placeFor(form));
      const { dx = 0, dy } = pose;
      if (dy === undefined) return { ...pose, eyeX: 0.5 };
      // for a line in the middle of the window
      const unit = unitOf(pose.zoom, width, height);
      return { ...pose, eyeX: 0.5 + (dx * unit) / width, eyeY: 0.5 - ((dy + EYES - EYE_LINE) * unit) / height };
    },

    get light() {
      return theatre.cast.light;
    },
    setLight(light, now = false) {
      theatre.light(light, now);
      how.lit?.(light);
    },
    get hold() {
      return theatre.cast.hold;
    },
    set hold(light) {
      theatre.cast.hold = light;
    },
    get pane() {
      const { person } = theatre.cast;
      if (!person?.body || theatre.opened(numbers.now("show")) < 0.02) return null;
      return theatre.cast.before;
    },
    windowBox() {
      const opened = theatre.opened(numbers.now("show"));
      if (opened < 0.02) return null;
      const { x, y, rx, ry } = ovalOf(view(), numbers.values());
      const inside = 0.62 * view().unit;
      return { x, y, rx: rx - inside, ry: (ry - inside) * opened };
    },

    words(box) {
      words.there = box !== null;
      if (box) words.goal = box;
    },
    get wordsAt() {
      return words.there ? words.goal : null;
    },
    picture: (of, wish = "") => theatre.picture(of, wish),
    engrave: (sheet) => theatre.engrave(sheet),
    get through() {
      return theatre.through;
    },
    set through(on) {
      theatre.through = on;
    },

    at([x, y]: Anchor): Point {
      const v = view();
      const { form, person } = theatre.cast;
      if (!form || !person) return toPage(v, numbers.now("hx") + x, y);
      return onHer(placeFor(form), theatre.lying(form, v, numbers.now("hx"), gaze.breath), x, y);
    },
    on(u, v): Point {
      const high = numbers.now("rh") * height;
      return [numbers.now("rx") * width + (u - 0.5) * high * theatre.aspect, numbers.now("ry") * height + (v - 0.5) * high];
    },
    css: (x, y) => toPage(view(), x, y),
    ring: () => ovalOf(view(), numbers.values()),
    get unit() {
      return view().unit;
    },

    size(w, h, ratio) {
      [width, height] = [w, h];
      theatre.size(w, h, ratio);
    },
    detail: 0,
    get card() {
      return theatre.card;
    },
    get soft() {
      return theatre.soft;
    },
    get drawing() {
      return theatre.drawing;
    },
    get resting() {
      return theatre.restsAt(string) && numbers.resting() && speech.resting && pointer.on < 0.002 && pointer.asked < 0.002;
    },

    move(dt, { voice, string: y }) {
      string = y;
      numbers.move(dt);
      parts.move(dt);
      pointer.asked *= Math.exp(-dt * 1.6);
      pointer.on += (pointer.asked - pointer.on) * ease(5, dt);
      follow(dt);
      const spoke = speech.talking;
      // before she has a mind only her voice is there, her lips are still
      speech.move(dt, voice, numbers.goal("lid") < 0.5);
      if (spoke && !speech.talking) gaze.silent();
      const at = looking === "you" ? null : looking === "pointer" ? toWorld(view(), pointer.x, pointer.y) : toWorld(view(), ...looking);
      gaze.move(dt, numbers.values(), { at, talking: speech.talking, loud: speech.loud, stress: speech.stress });
    },
    paint(dt, now) {
      const v = view();
      theatre.paint(dt, {
        ...now,
        s: numbers.values(),
        aim: numbers.goal("show"),
        parts: parts.now,
        view: v,
        gaze,
        speech,
        pointer: [pointer.x, pointer.y, pointer.on],
        words: words.at,
        detail: stage.detail,
      });
    },
    dispose: () => theatre.free(),
  };
  return stage;
}
