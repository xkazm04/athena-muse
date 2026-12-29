// The films of her for the row of seats, made by this window after she came here (ADR 0192): what
// scripts/athenas/films.mjs does in Chrome for the eleven, with the same script (public/athenas/matter/film.js). She
// is drawn off screen on a canvas of her own and wakes up picture by picture, and the daemon keeps what came of it.
//
// Nobody waits for them, so nobody may notice them: it goes on only in the moments the page has left over, a small
// step at a time, and never while a hand is on anything. What is not finished when the window closes is begun again
// the next time.

import { keepFilm } from "../../lib/athenas";
import type { AthenaForm } from "../../lib/contract";
import { useMain } from "../../main/store";
import { type Alive, alive } from "../meeting/stage/beings";
import { Card, type Program, type Surface } from "../meeting/stage/card";
import { kindOf } from "../meeting/stage/cast";
import { COLOURS, type Rgb } from "../meeting/stage/colours";
import type { Light } from "../meeting/types";
import { lightFor } from "./known";
import { canvasOf, FILM, type FilmKit, filmKit, seatOf, type SeatView } from "./seat";
import { cardOf, fetchManifest, neverHere, readShelf, useShelf } from "./shelf";

/** Nobody touched anything for so long, in ms. Not a setting: it is only there so that nobody ever notices this. */
const LEFT_ALONE_MS = 4000;
/** So much of an empty moment has to be left for one more step, in ms. */
const ROOM_MS = 5;
/** Ms until it looks again when there was no empty moment, or somebody was busy. */
const LATER_MS = 700;
/** Someone who comes back to the window for longer than this gets the card's memory back, and the film begins anew. */
const GIVES_UP_MS = 60_000;
/** She is seen from this second on, and half a second before she sleeps (`wake` on the bench of the documents). */
const WAKES_S = 0.5;
const FRAME = 1 / 60;
/** The bench's own seed, so that a film of hers is like one of the eleven's. */
const SEED = 7;

const LIGHTS: readonly Light[] = ["night", "dusk", "day"];

type Steps = Generator<void, void, void>;

interface Wanted {
  id: AthenaForm;
  light: Light;
}
const keyOf = ({ id, light }: Wanted, digest: string | undefined): string => `${id} ${digest ?? ""} ${light}`;

/** Films that were handed over, or could not be made: nobody makes one twice while the window is open, whatever the
 *  shelf says of it. */
const tried = new Set<string>();

/** The first film that is missing. */
export function wanted(): Wanted | null {
  const { cards, reading, trouble } = useShelf.getState();
  if (reading !== "here") return null;
  for (const card of cards) {
    const { id, films, digest } = card;
    if (neverHere(card) || trouble[id]) continue;
    const light = LIGHTS.find((l) => !films?.includes(l) && !tried.has(keyOf({ id, light: l }, digest)));
    if (light) return { id, light };
  }
  return null;
}

/** Her on the ground of her light, as the stage has it: light may add up beyond white and is cut at the very end. */
const SHOWN = `#version 300 es
precision highp float;
uniform sampler2D her;
out vec4 o;
void main() { o = vec4(min(texelFetch(her, ivec2(gl_FragCoord.xy), 0).rgb, 1.), 1.); }`;

type Place = ReturnType<FilmKit["placeOf"]>;

/** The canvas nobody sees, and a card of its own. */
class Desk {
  readonly canvas = canvasOf(1, 1);
  readonly card: Card;
  private readonly shown: Program;
  private surface: Surface | null = null;

  constructor() {
    const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
    if (!gl || gl.isContextLost()) throw new Error("there is no card to draw her on");
    this.card = new Card(gl);
    this.shown = this.card.program(SHOWN, "her film");
  }

  paint({ live, signal }: Alive, ground: Rgb, place: Place): HTMLCanvasElement {
    const { canvas, card } = this;
    const { gl } = card;
    const { W, H } = place;
    if (!this.surface || canvas.width !== W || canvas.height !== H) {
      [canvas.width, canvas.height] = [W, H];
      card.drop(this.surface);
      this.surface = card.surface(W, H, { deep: true, smooth: false });
    }
    card.clean();
    card.onto(this.surface);
    gl.clearColor(...ground, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    live.draw(signal.s, { ...place, fb: this.surface.frame });
    card.clean();
    card.onto(null, W, H);
    this.shown.use({ her: this.surface.texture });
    card.cover();
    return canvas;
  }

  free(): void {
    this.card.free();
    this.card.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** She wakes up on `her`, one small step at a time; what is left at the end is the film on `sheet`. */
function* taking(kit: FilmKit, her: Alive, desk: Desk, sheet: HTMLCanvasElement, { light, apart, seat }: { light: Light; apart: boolean; seat: SeatView }): Steps {
  const { live, signal } = her;
  const { ground, being } = COLOURS[light];
  signal.reset(0, SEED);
  const { s } = signal;
  for (const k of LIGHTS) s.light[k] = k === light ? 1 : 0;
  const colours = { bg: ground.ground, cool: being.cool, hot: ground.tip, you: being.you };
  for (const [k, v] of Object.entries(colours)) s.col[k as keyof typeof colours] = [...v];
  s.detail = 0;
  live.reset();
  let at = 0;
  let woken = false;
  function* play(second: number): Steps {
    while (at < second - 1e-6) {
      const next = Math.min(second, at + FRAME);
      signal.set({ force: kit.heldAt(next, seat) });
      if (!woken && at >= WAKES_S) {
        woken = true;
        signal.set({ wake: 1 });
      }
      signal.tick(next - at);
      at = next;
      desk.card.clean();
      live.step(s);
      yield;
    }
  }
  const paint = (place: Place) => desk.paint(her, ground.ground, place);
  yield* kit.take({ seat, film: FILM, sheet, ground: () => ground.ground.map((v) => v * 255), play, paint, canvas: canvasOf, apart });
}

const blobOf = (sheet: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((done, fail) => sheet.toBlob((b) => (b?.type === "image/webp" ? done(b) : fail(new Error("this window writes no WebP"))), "image/webp", quality));

/** Makes films for as long as any is missing, whenever the window has nothing else to do. Answers how it is ended. */
export function makeFilms(): () => void {
  let closed = false;
  let touched = performance.now();
  let pausedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle = 0;
  /** What is being made. */
  let work: { steps: Steps; what: Wanted; finish(): Promise<void> } | null = null;
  /** Who stands at the desk. Making her takes longer than any step after it, so she stays for her next film when that
   *  is of a light she knows. */
  let made: { of: string; desk: Desk; her: Alive | null } | null = null;
  let busy = false;

  const touch = () => (touched = performance.now());
  const HANDS = ["pointermove", "pointerdown", "wheel", "keydown", "touchmove"] as const;
  for (const hand of HANDS) addEventListener(hand, touch, { passive: true, capture: true });

  const drop = () => {
    work = null;
    made?.her?.free();
    made?.desk.free();
    made = null;
  };
  const later = (ms = LATER_MS) => {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(look, ms);
  };
  /** In the first meeting she may be talking while no hand is on anything. */
  const alone = () => performance.now() - touched > LEFT_ALONE_MS && useMain.getState().route.view !== "meet";

  async function begin(what: Wanted): Promise<void> {
    const manifest = await fetchManifest(what.id);
    if (!manifest || closed) return;
    const kit = await filmKit();
    const light = lightFor(what.id, what.light);
    const of = keyOf({ id: what.id, light: kindOf(light) }, cardOf(what.id)?.digest);
    if (made?.of !== of) {
      drop();
      made = { of, desk: new Desk(), her: null };
      // where the processor draws it would take minutes, and all of them would be felt
      if (made.desk.card.soft) throw new Error("only the processor draws here");
      const { desk } = made;
      const her = await alive(desk.card, what.id, kindOf(light));
      // everything was let go while she was on her way
      if (closed || made?.desk !== desk) return her.free();
      made.her = her;
    }
    const { desk, her } = made;
    if (!her) return;
    const sheet = canvasOf(FILM.width * FILM.columns, FILM.height * Math.ceil(FILM.moments / FILM.columns));
    const steps = taking(kit, her, desk, sheet, { light, apart: light !== what.light, seat: seatOf(manifest.places) });
    const finish = async () => void (await keepFilm(what.id, what.light, await blobOf(sheet, kit.QUALITY)));
    work = { steps, what, finish };
  }

  /** Whatever goes wrong with one film is over with it: the still stays, and the others are made all the same. */
  function gaveUp(what: Wanted, e: unknown): void {
    console.warn(`no film of ${what.id} (${what.light}):`, e);
    tried.add(keyOf(what, cardOf(what.id)?.digest));
    drop();
  }

  async function look(): Promise<void> {
    if (closed || busy) return;
    if (!alone()) {
      pausedAt ||= performance.now();
      if (work && performance.now() - pausedAt > GIVES_UP_MS) drop();
      return later();
    }
    pausedAt = 0;
    if (!work) {
      const what = wanted();
      // whoever comes here later is heard of through the shelf
      if (!what) return drop();
      busy = true;
      await begin(what).catch((e) => gaveUp(what, e));
      busy = false;
      if (!work) return later();
    }
    if (idle) cancelIdleCallback(idle);
    if (typeof requestIdleCallback === "function") idle = requestIdleCallback(step, { timeout: LATER_MS });
    else timer = setTimeout(() => step(null), 16);
  }

  function step(left: IdleDeadline | null): void {
    idle = 0;
    if (closed || busy || !work) return;
    const { steps, what, finish } = work;
    // a page that is busy all the time has no moment to give, and somebody may have come since it was asked for
    if (left?.didTimeout || !alone()) return later();
    let done = false;
    try {
      do done = steps.next().done === true;
      while (!done && alone() && (left ? left.timeRemaining() > ROOM_MS : false));
    } catch (e) {
      gaveUp(what, e);
      return later();
    }
    if (!done) return void look();
    busy = true;
    void finish()
      .then(
        () => {
          tried.add(keyOf(what, cardOf(what.id)?.digest));
          work = null;
          // what is missing now is read off the shelf
          return readShelf();
        },
        (e) => gaveUp(what, e),
      )
      .finally(() => {
        busy = false;
        later();
      });
  }

  const heard = useShelf.subscribe((s, was) => {
    if (s.cards === was.cards) return;
    // she is gone, or another version of her came
    if (work && !s.cards.some((c) => c.id === work!.what.id && !c.films?.includes(work!.what.light))) drop();
    later();
  });
  later();

  return () => {
    closed = true;
    heard();
    clearTimeout(timer);
    if (idle) cancelIdleCallback(idle);
    for (const hand of HANDS) removeEventListener(hand, touch, { capture: true });
    drop();
  };
}

/** Tests begin with nothing that was tried. */
export const forgetTried = (): void => tried.clear();
