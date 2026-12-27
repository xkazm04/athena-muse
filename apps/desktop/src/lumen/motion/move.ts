// How a thing on a page comes, goes and settles, with the Motion library's small `animate` (motion/mini): it
// writes Web Animations, so the browser moves them without us. Everything here ends clean: a thing that has
// arrived carries nothing of its way, whether it got there or was cut off, and the page's own rules hold again.
//
// Only opacity, `translate` and, for a panel that takes the stage, `clip-path` move. `translate` is a property
// of its own, so a thing's own `transform` stays what it is. Opacity is moved on each panel and never on what
// holds them: a panel sees the light behind it through its glass, and a holder that fades takes that away.
//
// Many things start in the same moment. What they need to know is read at once, and all of it is written
// together just before the page is drawn (`later`): a read after a write makes the browser work the page out anew.

import { animate } from "motion/mini";
import { motionStilled } from "../../ui/look";
import { EASE, LAST_STARTS, TIME, type Ease } from "./tokens";

type Offset = readonly [x: number, y: number];

/** What is on its way right now, and how it is put at its place at once. */
const moving = new Map<Element, Set<() => void>>();

/** Whether things move here: not when the person asked for calm, and not where nothing can (a test's page). */
export const canMove = (): boolean => !motionStilled() && typeof Element.prototype.animate === "function";

export const isMoving = (el: Element | null): boolean => !!el && moving.has(el);

const halt = (el: Element): void => moving.get(el)?.forEach((stop) => stop());

/** Puts what is on its way in `root` where it was going, `root` itself too. */
export function land(root: Element): void {
  for (const el of [...moving.keys()]) if (root.contains(el) || !el.isConnected) halt(el);
}

let writes: (() => void)[] = [];

/** Writes to the page when everybody has read it, still before it is drawn. */
export function later(write: () => void): void {
  if (!writes.length)
    queueMicrotask(() => {
      const all = writes;
      writes = [];
      for (const w of all) w();
    });
  writes.push(write);
}

/** How much a grid holds more than it can show, by where its panels belong and not by where they are drawn (px). */
export function overOf(grid: HTMLElement): number {
  let end = 0;
  let from = grid.offsetTop;
  for (const el of grid.children) {
    if (!(el instanceof HTMLElement) || el.dataset.left !== undefined) continue;
    if (el.offsetParent === grid) from = 0;
    end = Math.max(end, el.offsetTop + el.offsetHeight);
  }
  return end - from - grid.clientHeight;
}

/** The grids whose panels are on their way, and how many of them. One that holds them all shows no scrollbar for it. */
const holding = new Map<HTMLElement, number>();

function hold(grid: HTMLElement): void {
  const n = holding.get(grid) ?? 0;
  holding.set(grid, n + 1);
  if (!n && overOf(grid) < 2) later(() => holding.has(grid) && (grid.dataset.moving = ""));
}

function release(grid: HTMLElement): void {
  const n = (holding.get(grid) ?? 1) - 1;
  if (n) return void holding.set(grid, n);
  holding.delete(grid);
  delete grid.dataset.moving;
}

const at = ([x, y]: Offset) => `${x}px ${y}px`;

interface Way {
  delay?: number;
  duration: number;
  ease?: Ease;
  /** The ease of its opacity, when that has one of its own. */
  fade?: Ease;
  /** What happens when it has ended, there or cut off. */
  ended?: () => void;
  /** What moves on it already goes on, but for the properties named here. */
  beside?: boolean;
  /** Stands at its beginning until this is settled. */
  start?: Promise<unknown>;
}

/** Moves one thing's properties and gives them back to the page's rules at the end. */
function go(el: HTMLElement, props: Record<string, string[] | number[]>, { delay = 0, duration, ease = EASE.settle, fade = ease, ended, beside, start }: Way): void {
  if (!beside) halt(el);
  const names = Object.keys(props).map((p) => (p === "clipPath" ? "clip-path" : p));
  const own = names.map((p) => el.style.getPropertyValue(p));
  // a copy on its way out (Leaves.tsx) takes no room on the grid
  const grid = el.dataset.left === undefined && el.parentElement?.classList.contains("lm-canvas") ? el.parentElement : null;
  if (grid) hold(grid);
  const all = moving.get(el) ?? new Set();
  let playing: ReturnType<typeof animate> | null = null;
  const free = () => {
    if (!all.delete(stop)) return;
    if (!all.size) moving.delete(el);
    if (grid) release(grid);
    if (playing) names.forEach((p, i) => (own[i] ? el.style.setProperty(p, own[i]!) : el.style.removeProperty(p)));
    ended?.();
  };
  const stop = () => {
    playing?.cancel();
    free();
  };
  moving.set(el, all.add(stop));
  later(() => {
    if (!all.has(stop)) return;
    const way = { delay, duration, ease, autoplay: !start };
    playing = animate(el, props, { ...way, opacity: { ...way, ease: fade } });
    void start?.then(() => all.has(stop) && playing?.play());
    void playing.then(free);
  });
}

/** How much of a thing is seen once it is there: its own opacity. A panel's is all of it: a page that comes may
 *  still wear for a moment that a panel of the page before it was open. */
const fullOf = (el: Element): number => (el.classList.contains("lm-panel") ? 1 : Number(getComputedStyle(el).opacity) || 1);

interface When {
  delay?: number;
  tempo?: number;
  start?: Promise<unknown>;
}

const come = (el: HTMLElement, full: number, from: Offset, way: Way) => go(el, { opacity: [0, full], translate: [at(from), at([0, 0])] }, way);

/** Things that come one after the other, from an offset; a list among them comes as one. */
export function enter(parts: readonly (HTMLElement | readonly HTMLElement[])[], from: Offset, { delay = 0, tempo = 1, start }: When = {}): void {
  if (!parts.length || !canMove()) return;
  const step = Math.min(TIME.step, LAST_STARTS / Math.max(1, parts.length - 1));
  const all = parts.flatMap((part, i) => [part].flat().map((el) => ({ el: el as HTMLElement, i })));
  for (const { el } of all) halt(el);
  for (const { el, i } of all) come(el, fullOf(el), from, { delay: (delay + i * step) * tempo, duration: TIME.enter * tempo, start });
}

/** What a thing shows is there now, or says something else: it comes up in its place. One that is still on its way
 *  brings it along. */
export function settle(els: readonly HTMLElement[], from: Offset, { delay = 0, tempo = 1 }: When = {}): void {
  if (!canMove()) return;
  for (const el of els) if (!isMoving(el)) come(el, fullOf(el), from, { delay: delay * tempo, duration: TIME.settle * tempo });
}

/** A thing that stays has another place on the page: it glides there from where it was seen. */
export function shift(el: HTMLElement, by: Offset, { tempo = 1 }: When = {}): void {
  if (!canMove()) return;
  const [x = 0, y = 0] = getComputedStyle(el).translate.split(" ").map((n) => parseFloat(n) || 0);
  go(el, { translate: [at([by[0] + x, by[1] + y]), at([0, 0])] }, { duration: TIME.move * tempo, beside: true });
}

/** A thing goes, and is taken away when it is gone. It fades at once and gathers speed on its way: what comes in
 *  its place is read, not both. */
export function leave(el: HTMLElement, to: Offset, { tempo = 1, seen = 1 }: When & { seen?: number } = {}): void {
  go(el, { opacity: [seen, 0], translate: [at([0, 0]), at(to)] }, { duration: TIME.leave * tempo, ease: EASE.leave, fade: EASE.settle, ended: () => el.remove() });
}

/** The part of `whole` that `part` covers, as a clip of `whole`. */
function clipTo(whole: DOMRect, part: DOMRect, radius: number): string {
  const side = (n: number) => `${Math.max(0, n).toFixed(1)}px`;
  return `inset(${side(part.top - whole.top)} ${side(whole.right - part.right)} ${side(whole.bottom - part.bottom)} ${side(part.left - whole.left)} round ${radius}px)`;
}

/** All of it, with room for the shadow around it, so that nothing appears when the clip is taken away. */
const unclipped = (radius: number) => `inset(-70px -70px -70px -70px round ${radius}px)`;

/** A panel takes the stage: `whole` is where it stands now, `from` the place it had. */
export function grow(el: HTMLElement, whole: DOMRect, from: DOMRect, radius: number, { tempo = 1 }: When = {}): void {
  if (canMove()) go(el, { clipPath: [clipTo(whole, from, radius), unclipped(radius)] }, { duration: TIME.move * tempo });
}

/** A panel's copy goes back from `whole` into the place the panel has again, and is taken away there. */
export function shrink(el: HTMLElement, whole: DOMRect, into: DOMRect, radius: number, { tempo = 1 }: When = {}): void {
  go(el, { clipPath: [unclipped(radius), clipTo(whole, into, radius)], opacity: [1, 0] }, { duration: TIME.settle * tempo, ended: () => el.remove() });
}
