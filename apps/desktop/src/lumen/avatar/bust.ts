// Her, small and alive, on whatever the page has behind her (ADR 0116): the same beings the first meeting draws
// (meeting/stage), without its ground and its line. One canvas, as large as the portrait, clear where she is not.
// She follows the pointer with her eyes, thinks while Athena works, and speaks while Athena speaks.
//
// She is seen all day, so she costs nothing while nobody looks: every other picture of the screen at rest, none
// after a while without a hand on the mouse or the keyboard, and none while the window is out of sight.

import type { AthenaForm, Light, Part } from "../meeting/types";
import { type Body, beingsFor } from "../meeting/stage/beings";
import { EYES } from "../meeting/stage/camera";
import { Card, type Program, type Surface } from "../meeting/stage/card";
import { Cast, kindOf, type Part as Role } from "../meeting/stage/cast";
import { COLOURS } from "../meeting/stage/colours";
import { Gaze } from "../meeting/stage/gaze";
import type { Lying } from "../meeting/stage/painter";
import { PLACE_OF } from "../meeting/stage/places";
import { Speech } from "../meeting/stage/speech";
import { clamp, move, spring } from "../meeting/stage/springs";
import { FACE } from "./framing";
import { says, WAVE } from "./lips";

/** What she is doing. */
export interface Mood {
  /** Athena works on something. */
  thinks: boolean;
  /** She says it: her lips move. */
  speaks: boolean;
  /** The microphone is open for her. */
  hears: boolean;
}

export interface Bust {
  readonly canvas: HTMLCanvasElement;
  /** Who she is, and in which light. She changes when she is ready; the last wish counts. */
  wear(form: AthenaForm, light: Light): Promise<void>;
  mood(mood: Mood): void;
  /** Whether there is somebody to see her: without a place on the page she waits. */
  shown(on: boolean): void;
  dispose(): void;
}

export interface BustHow {
  calm: boolean;
  /** She stands there for the first time. */
  here(): void;
  /** The graphics card is gone, or she broke: whoever shows her shows something else. */
  gone(): void;
}

const HOW: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" };

/** Her alone, melting into the page at the edge of the circle. */
const MELT = `#version 300 es
precision highp float;
uniform sampler2D her;
uniform vec2 res;
uniform float gain, alpha;
out vec4 o;
void main() {
  vec4 c = texelFetch(her, ivec2(gl_FragCoord.xy), 0);
  float r = length(gl_FragCoord.xy / res * 2. - 1.);
  c.rgb *= gain;
  o = c * (1. - smoothstep(.78, .97, r)) * alpha;
}`;

/** Px on the page beyond which nobody sees more of her, and more pixels than two for one nobody sees either. */
const MOST_PX = 320;
const SHARPEST = 2;
const LONGEST = 0.05;
/** Seconds between two pictures at rest: half of what most screens show. */
const EASY = 1 / 32;
/** Without a hand on anything for so long she holds still; the next movement finds her where she was. */
const STILL_AFTER_MS = 45_000;
/** The pointer has her eyes for so long after it moved. */
const LOOKS_MS = 3500;
/** Px of the page for one unit of her world, for how far away a pointer is. */
const UNIT = 13;
/** Pictures it takes until somebody who asked for less movement sees her whole. */
const CALM_PICTURES = 3;
const PARTS: Record<Part, number> = { mind: 1, eyes: 1, voice: 1, tone: 1, hear: 1, draw: 1 };

/** Null where nothing can be drawn (no graphics card, or only the processor does its work: too dear all day). */
export function createBust(canvas: HTMLCanvasElement, how: BustHow): Bust | null {
  const { calm } = how;
  const gl = canvas.getContext("webgl2", HOW);
  if (!gl || typeof gl.createProgram !== "function" || gl.isContextLost()) return null;
  let card: Card;
  let melt: Program;
  try {
    card = new Card(gl);
    if (card.soft) throw new Error("only the processor draws here");
    melt = card.program(MELT, "her portrait");
  } catch {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const maker = beingsFor(card);
  const gaze = new Gaze(calm);
  const speech = new Speech();
  const show = spring(0, 2.2);
  const think = spring(0, 3);
  const hear = spring(0, 5);
  let light: Light = "night";
  let wish: AthenaForm | null = null;
  let mood: Mood = { thinks: false, speaks: false, hears: false };
  let her: Surface | null = null;
  let size = 0;
  let ratio = 1;
  let visible = false;
  let closed = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let pictures = 0;
  let touched = performance.now();
  let looked = -Infinity;
  const pointer = { x: 0, y: 0 };

  const broke = (e: unknown) => {
    if (closed) return;
    console.warn("her portrait cannot be drawn:", e);
    bust.dispose();
    how.gone();
  };
  const cast = new Cast<Body>(maker, light, (_, e) => broke(e));

  const busy = () => mood.thinks || mood.speaks || mood.hears;
  /** Somebody may be looking, or she shows that something is under way. */
  const lively = () => busy() || (!document.documentElement.hasAttribute("data-away") && performance.now() - touched < STILL_AFTER_MS);

  function measure(): void {
    size = Math.min(MOST_PX, canvas.clientWidth);
    ratio = Math.min(SHARPEST, devicePixelRatio || 1);
    const px = Math.round(size * ratio);
    if (!px || canvas.width === px) return;
    canvas.width = canvas.height = px;
    card.drop(her);
    her = card.surface(px, px, { deep: true, smooth: false });
  }

  /** Her eyes find the pointer, wherever on the page it is, and come back to the person. */
  function eyes(now: number): readonly [number, number] | null {
    if (calm || now - looked > LOOKS_MS) return null;
    const box = canvas.getBoundingClientRect();
    const [x, y] = [pointer.x - (box.left + box.width / 2), pointer.y - (box.top + box.height / 2)];
    return [clamp(x / UNIT, -30, 30), EYES - clamp(y / UNIT, -22, 22)];
  }

  function paint(dt: number, now: number): void {
    time += dt;
    move(show, dt);
    think.goal = mood.thinks ? 1 : 0;
    hear.goal = mood.hears ? 0.16 : 0;
    move(think, dt);
    move(hear, dt);
    speech.move(dt, mood.speaks && !calm ? says(time) : null, true);
    gaze.move(dt, { hx: 0, turn: 0, tilt: 0 }, { at: eyes(now), talking: speech.talking, loud: speech.loud, stress: speech.stress });
    const roles = cast.move(dt, { show: show.at, calm });
    const px = canvas.width;
    card.clean();
    card.onto(null, px, px);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    for (const r of roles) draw(r, dt, px);
    card.clean();
  }

  function draw({ person, body, share, change, quiet }: Role<Body>, dt: number, px: number): void {
    if (!her) return;
    const [x, y, half] = FACE[person.form];
    const k = px / (2 * half);
    const lying: Lying = [px / 2 - x * k, px / 2 - y * k + gaze.breath * k * 1.5, k];
    const stands = PLACE_OF[person.form];
    const own = body.lightOf(person.apart ? cast.before : light);
    const { ground, being } = COLOURS[own];
    body.step(
      {
        dt,
        yaw: gaze.yaw.at,
        pitch: gaze.down,
        roll: gaze.roll.at,
        eyes: gaze.eyes,
        lid: 0,
        blink: gaze.blink,
        brow: think.at * 0.25,
        nodding: gaze.nodding,
        shape: speech.shape,
        talking: speech.talking && !quiet,
        loud: quiet ? 0 : speech.level,
        beat: speech.beat,
        heard: speech.history,
        wave: mood.speaks ? WAVE : null,
        you: hear.at,
        think: think.at,
        parts: PARTS,
        touch: [0, 0, 0],
        light: own,
        colours: { bg: ground.ground, cool: being.cool, hot: ground.tip, you: being.you },
        leaving: !body.one && !person.apart && body.kind !== kindOf(light),
        calm,
        detail: 1,
      },
      { show: show.at, goal: show.goal, stir: 0, change, calm },
      false,
      null,
      { lying, width: px, ratio },
    );
    const alpha = clamp((show.at - 0.003) / 0.3) * share * body.waking.light;
    if (alpha < 0.002) return;
    card.clean();
    card.onto(her);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    body.paint(her, lying, stands.line ? lying[1] + stands.line[own] * k : -1, ratio);
    card.clean();
    card.onto(null, px, px);
    gl!.enable(gl!.BLEND);
    melt.use({ her: her.texture, res: [px, px], gain: body.kind === "day" && !body.one ? 1 : stands.gain, alpha });
    card.cover();
  }

  function go(): void {
    if (closed || frame || !visible || document.hidden || !cast.person) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    frame = 0;
    if (closed || !visible) return;
    const since = last ? (now - last) / 1000 : 1 / 60;
    const settled = show.at > 0.99 && !cast.turning && (cast.person?.body?.waking.wake ?? 0) > 0.99;
    if (settled && !busy() && now - looked > 400 && since < EASY) {
      frame = requestAnimationFrame(tick);
      return;
    }
    last = now;
    try {
      if (melt.ready) {
        measure();
        paint(Math.min(LONGEST, since), now);
        if (++pictures === 2) how.here();
      }
    } catch (e) {
      return broke(e);
    }
    // asked for less movement she stands there as she is, until she is somebody else or something begins
    if (calm ? !settled || pictures < CALM_PICTURES || cast.turning || busyChanges() : !settled || lively()) frame = requestAnimationFrame(tick);
  }
  const busyChanges = () => Math.abs(think.at - think.goal) > 0.01 || Math.abs(hear.at - hear.goal) > 0.01;

  const onPointer = (e: PointerEvent) => {
    Object.assign(pointer, { x: e.clientX, y: e.clientY });
    looked = touched = performance.now();
    if (!calm) go();
  };
  const onTouched = () => {
    touched = performance.now();
    go();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    broke(new Error("the graphics card was lost"));
  };
  addEventListener("pointermove", onPointer, { passive: true });
  addEventListener("keydown", onTouched, { passive: true });
  addEventListener("focus", onTouched);
  document.addEventListener("visibilitychange", onTouched);
  canvas.addEventListener("webglcontextlost", onLost);

  const bust: Bust = {
    canvas,
    async wear(form, next) {
      wish = form;
      if (cast.form === form && light === next) return;
      await cast.have(form, next);
      if (closed || wish !== form) return;
      if (light !== next) {
        light = next;
        cast.relight(next, !cast.person);
      }
      cast.wear(form, { show: show.at, calm });
      cast.keep([]);
      show.goal = 1;
      if (calm) show.at = 1;
      pictures = 0;
      onTouched();
    },
    mood(next) {
      mood = next;
      go();
    },
    shown(on) {
      visible = on;
      if (on) onTouched();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    dispose() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", onPointer);
      removeEventListener("keydown", onTouched);
      removeEventListener("focus", onTouched);
      document.removeEventListener("visibilitychange", onTouched);
      canvas.removeEventListener("webglcontextlost", onLost);
      try {
        cast.free();
        card.free();
      } catch {
        // a card that is gone takes nothing back
      }
      maker.close();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
  return bust;
}
