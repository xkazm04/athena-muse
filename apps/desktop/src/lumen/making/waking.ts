// The moment somebody comes alive (ADR 0192). The kept picture lies exactly where whoever is in it will stand, so
// it is the same one who is there from the first instant on, and nothing is swapped: the same embers are in the picture
// and in the being. They come loose and sink into the line, where they lie as a glowing heap; in the dark over it the
// eyes begin to glow, the lids lift, and only then the embers rise and gather around them.
//
// The eyes are those of the two pictures: behind the lids of the one lie the open eyes of the other. Whoever keeps them
// shut only begins to glow. All times are in ms and were set by eye; together it is six seconds.

import type { Found } from "../athenas/alive";
import { placeFor } from "../athenas/known";
import type { Her as Alive } from "../her/scene";
import { EYES, unitOf, viewOf } from "../meeting/stage/camera";
import { EYE_LINE, lyingOf } from "../meeting/stage/places";
import type { AthenaForm, StageGoals } from "../meeting/types";
import type { Pose } from "./places";

/** A picture on the page: its upper left corner in px, and px for one of its points. */
export type Laid = readonly [x: number, y: number, scale: number];

const size = (el: HTMLElement) => ({ w: el.clientWidth || innerWidth, h: el.clientHeight || innerHeight });
const viewFor = (root: HTMLElement, pose: Pose) => {
  const { w, h } = size(root);
  return { w, h, view: viewOf({ ...(pose.her as { eyeX: number; eyeY: number; zoom: number }), hx: 0 }, w, h) };
};

/** Before anybody knows the eyes, it is taken to be a head on its shoulders that fills its frame as most do. */
const EYES_AT = 0.42;
const TALL = 0.034;
export function laidBefore(root: HTMLElement, pose: Pose, found: Found): Laid {
  const { w, h, view } = viewFor(root, pose);
  const k = view.unit / (found.h * TALL);
  return [pose.her.eyeX! * w - (found.x + found.w / 2) * k, pose.her.eyeY! * h - (found.y + found.h * EYES_AT) * k, k];
}
/** Whoever is on the shelf says it to the point. */
export function laidOn(root: HTMLElement, pose: Pose, form: AthenaForm, found: Found): Laid {
  const { h, view } = viewFor(root, pose);
  const [x, y, k] = lyingOf(placeFor(form), view, 0, 0, pose.line * h, 0, 1);
  return [x - found.x * k, y - found.y * k, k];
}
export const laidCss = ([x, y, k]: Laid): string => `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${k.toFixed(5)})`;

/** One eye as a manifest has it: the ends of its lids, and where they lie open and shut. */
export interface EyeOf {
  x: readonly number[];
  rim: readonly number[];
  shut: readonly number[];
  iris: readonly number[];
}
/** A round place in a picture, in its points: what is seen of an eye in the dark. */
export interface Round {
  x: number;
  y: number;
  rx: number;
  ry: number;
}
/** So much wider and higher than the eye itself: its light falls on what is around it. */
const AROUND = { wide: 0.68, high: 1.15 } as const;
export function eyesIn(eyes: readonly EyeOf[], found: Found): Round[] {
  const most = (v: readonly number[]) => Math.max(...v);
  const least = (v: readonly number[]) => Math.min(...v);
  return eyes.map(({ x, rim, shut, iris }) => {
    const wide = most(x) - least(x);
    const high = Math.max(most(shut) - least(rim), iris[2]! * 2);
    return { x: found.x + (least(x) + most(x)) / 2, y: found.y + iris[1]!, rx: wide * AROUND.wide, ry: Math.min(high * AROUND.high, wide * AROUND.wide) };
  });
}
/** The mask through which only the eyes are seen, lifted so far (0 to 1). */
const SPOT = "radial-gradient(closest-side, var(--lm-mask) 46%, transparent)";
export const spots = (eyes: readonly Round[], open: number): { maskSize: string; maskPosition: string } => ({
  maskSize: eyes.map(({ rx, ry }) => `${(rx * 2).toFixed(1)}px ${(ry * 2 * open).toFixed(1)}px`).join(),
  // lids lift from the lower one on: what is open first lies a little under the middle
  maskPosition: eyes.map(({ x, y, rx, ry }) => `${(x - rx).toFixed(1)}px ${(y - ry * open + (1 - open) * ry * 0.3).toFixed(1)}px`).join(),
});

const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await new Promise((go) => requestAnimationFrame(go));
};
const run = (el: Element, steps: Keyframe[], ms: number, easing = "ease-in-out") => el.animate(steps, { duration: ms, fill: "forwards", easing }).finished.then(() => undefined, () => undefined);

export interface Moment {
  alive: Alive;
  root: HTMLElement;
  /** Where whoever wakes will stand. */
  pose: Pose;
  /** The kept picture; the eyes of it, and those of the second one, each alone. */
  picture: HTMLElement;
  open: HTMLElement;
  shut: HTMLElement;
  eyes: readonly Round[];
  /** The lids stay down: these are eyes that glow behind them. */
  closed: boolean;
  calm: boolean;
  /** The page goes: nothing is asked of the one who stands there any more. */
  gone: AbortSignal;
}

/** Where a glowing heap lies on the line of this page (meeting/stage/places.ts, which knows it for a line in the middle
 *  of the window). */
export function asleepOn({ stage }: Alive, root: HTMLElement, line: number): Partial<StageGoals> {
  const { w, h } = size(root);
  const { dx = 0, dy, zoom = 55, cutA = 0.496, cutB = 0.39 } = stage.sleep();
  const unit = unitOf(zoom, w, h);
  const down = line - 0.5;
  return { eyeX: 0.5 + (dx * unit) / w, ...(dy === undefined ? {} : { eyeY: line - ((dy + EYES - EYE_LINE) * unit) / h }), zoom, cutA: cutA + down, cutB: cutB + down };
}

/** Where the eyes are is known to the point only now: the picture goes the last bit by itself. */
export async function settles(picture: HTMLElement, to: Laid, calm: boolean): Promise<void> {
  const from = getComputedStyle(picture).transform;
  picture.style.transform = laidCss(to);
  if (!calm) await picture.animate([{ transform: from }, { transform: laidCss(to) }], { duration: 700, easing: "ease-in-out" }).finished.catch(() => undefined);
}

/** Awake, in place, under the picture. */
async function under({ alive }: Moment): Promise<void> {
  alive.stage.all(true, true);
  // first asleep, where this page shows nothing of it: nobody is told anything before they are drawn
  alive.stage.jump({ show: 0.21, lid: 0 });
  alive.moves(12);
  await frames(3);
  // to be there at once is to be awake at once (meeting/stage/waking.ts)
  alive.stage.jump({ show: 1, lid: 0 });
  await frames(3);
}

/** The eyes begin to glow, and the lids lift. */
function eyesOpen({ open, shut, eyes, closed, alive, root, calm }: Moment, at: number): void {
  for (const el of [open, shut]) Object.assign(el.style, { maskImage: eyes.map(() => SPOT).join(), maskRepeat: "no-repeat", ...spots(eyes, 1) });
  const lit = closed ? open : shut;
  void run(lit, [{ opacity: 0 }, { opacity: 1 }], GLIMMER);
  if (closed) return;
  setTimeout(() => {
    // the line answers when somebody is there
    if (!calm) alive.line.hit(root.clientWidth / 2, 12, 60);
    void run(open, [{ opacity: 1, ...(calm ? { opacity: 0 } : spots(eyes, 0.04)) }, { opacity: 1, ...spots(eyes, 1) }], LIFT, "cubic-bezier(.3,.1,.2,1)");
    void run(shut, [{ opacity: 1 }, { opacity: 0 }], LIFT);
  }, at);
}

const GLIMMER = 420;
const LIFT = 520;
/** What falls loses some of its light: sparks as pale as snow that cross each other would flicker (WCAG 2.3.1). */
const FALLS = 0.62;
/** Short: a head that comes up is already moving a little, and its own eyes are not to be seen beside these. */
const HANDS_OVER = 380;

/** Settles when somebody is there. Rejects when the page went meanwhile. */
export async function wakes(m: Moment): Promise<void> {
  const { alive, picture, open, shut, pose, root, closed, calm, gone } = m;
  const { stage } = alive;
  const wait = async (ms: number) => {
    await new Promise<void>((done) => setTimeout(done, ms));
    gone.throwIfAborted();
  };
  if (calm) {
    // nothing falls and nothing gathers: it gets dark, the eyes open, and whoever they belong to is there
    void run(picture, [{ opacity: 1 }, { opacity: 0 }], 600);
    await wait(900);
    eyesOpen(m, 500);
    await wait(1900);
    void run(picture, [{ opacity: 0 }, { opacity: 1 }], 900);
    await wait(900);
    await under(m);
    gone.throwIfAborted();
    for (const el of [picture, open, shut]) void run(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], 400);
    return wait(400);
  }
  await under(m);
  gone.throwIfAborted();
  void run(picture, [{ opacity: 1 }, { opacity: 0 }], 650);
  await wait(330);
  const canvas = root.querySelector(".lm-her__stage");
  const dim = canvas?.animate([{ opacity: 1 }, { opacity: FALLS }], { duration: 700, fill: "forwards", easing: "ease-in-out" });
  // the canvas is the window's own and goes to another seat when this page goes: it takes nothing along
  gone.addEventListener("abort", () => dim?.cancel(), { once: true });
  stage.to({ lid: 1 }, 7);
  stage.to({ show: 0.21, stir: 0 }, 13);
  stage.to(asleepOn(alive, root, pose.line), 2.1);
  await wait(1400);
  eyesOpen(m, 460);
  await wait(closed ? 300 : 560);
  // the first ones rise where the heap lies, and all of it comes up with them; the last ones come to the face, and
  // they take over from the picture
  stage.to({ show: 1, lid: 0 }, 4);
  await wait(480);
  stage.to(pose.her, 3);
  await wait(480);
  canvas?.animate([{ opacity: FALLS }, { opacity: 1 }], { duration: 1200, easing: "ease-in-out" });
  dim?.cancel();
  await wait(1200);
  for (const el of [open, shut]) void run(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], HANDS_OVER);
  await wait(700);
}
