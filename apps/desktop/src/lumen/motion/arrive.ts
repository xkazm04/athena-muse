// A page's parts come in one after the other: the words over it first, then its panels in reading order. The
// shell says when a page came and by which way (passage.tsx); the parts are read from what stands there, so a
// stage registers nothing. A panel that comes later, once its data is read, comes in by itself.

import { offsets, type Course } from "./course";
import { canMove, enter, land } from "./move";
import { LAST_STARTS, tempoOf, TIME } from "./tokens";

/** More parts than this are one part: nobody could follow them. */
const MOST = 16;

/** While the page before it fades, the first part waits this long (seconds): two titles are not read at once, and
 *  the stage is never empty. */
const AFTER_THE_OLD = 0.05;

/** When the words over the page, and the parts after them, have their turn: what is read a moment later joins in
 *  there (performance.now(), ms). */
let turn = { words: 0, parts: 0 };
const until = (at: number) => Math.max(0, at - performance.now()) / 1000;

/** How long a word over the page waits for its turn, when the page is still coming in (seconds). */
export const wordsWait = (): number => until(turn.words);

/** What the person sees come. Not she: she stands in the window and goes from page to page by herself (her/Seat.tsx).
 *  Not a heading for a screen reader alone, nor an empty place for words: nobody would see it take its turn, and what
 *  follows would only come later. */
const shown = (el: Element): el is HTMLElement =>
  el instanceof HTMLElement &&
  el.checkVisibility?.() !== false &&
  !el.matches("[data-seat]") &&
  getComputedStyle(el).clipPath !== "inset(50%)" &&
  (el.hasChildNodes() || (el.offsetWidth > 0 && el.offsetHeight > 0));

/** What she stands in is no part: with it she would fade away and come again. What stands beside her there is. */
const besideHer = (el: HTMLElement): HTMLElement[] => (el.querySelector("[data-seat]") ? [...el.children].filter(shown).flatMap(besideHer) : [el]);

/** The parts of a page: a grid's panels, or what stands side by side in a stage that draws itself. */
export function partsOf(body: Element): HTMLElement[] {
  const parts = [...body.children].filter(shown).flatMap((el) => {
    const inside = [...el.children].filter(shown);
    return el.classList.contains("lm-canvas") || (inside.length > 1 && inside.length <= MOST) ? inside : [el];
  });
  return (parts.length > MOST ? [...body.children].filter(shown) : parts).flatMap(besideHer);
}

function headOf(stage: Element, stepsStay: boolean): HTMLElement[] {
  return [".lm-kicker", ".lm-stepper", ".lm-title", ".lm-tools", ".lm-sources"]
    .filter((s) => !(stepsStay && s === ".lm-stepper"))
    .flatMap((s) => [...stage.querySelectorAll<HTMLElement>(`.lm-head ${s}:not([data-left])`)]);
}

/** How a page is put there. */
export interface Coming {
  /** The page before it still fades over it, from the moment this is settled: they start together, however long
   *  the browser takes to draw the new one. */
  over?: Promise<unknown>;
  /** Its stepper stood there before. */
  stepsStay?: boolean;
}

/** Brings the page on `stage` in. One that brings its own parts in says so (`StageOwner.entrance`, on the stage as
 *  `data-entrance`): two movements over each other are twice as long, and each hides the other. A head still comes with
 *  the page. Answers for how long its parts are on their way, in seconds from when `over` is settled; 0 where nothing
 *  moves. One that brings its own in is given as long. */
export function arrive(stage: HTMLElement, course: Course, { over, stepsStay = false }: Coming = {}): number {
  waiting.clear();
  land(stage);
  const body = stage.querySelector(".lm-stage__body");
  const head = headOf(stage, stepsStay);
  const { from } = offsets(course, getComputedStyle(stage).direction === "rtl");
  const delay = over ? AFTER_THE_OLD : 0;
  const tempo = tempoOf(stage);
  // the words over the page are one part, however many pieces they have
  enter([...(head.length ? [head] : []), ...(body && stage.dataset.entrance !== "own" ? partsOf(body) : [])], from, { delay, tempo, start: over });
  const mine = (turn = { words: 0, parts: 0 });
  const begin = () => {
    mine.words = performance.now() + delay * tempo * 1000;
    mine.parts = mine.words + TIME.step * tempo * 1000;
  };
  begin();
  void over?.then(begin);
  return canMove() ? (delay + LAST_STARTS + TIME.enter) * tempo : 0;
}

const waiting = new Set<HTMLElement>();

/** A panel has just been put on the page. With a page that comes in, it is one of its parts (`arrive`, which
 *  runs in the same commit after it); on a page that stands already, it comes in by itself, with the others
 *  that came with it. */
export function appear(el: HTMLElement): () => void {
  if (!waiting.size)
    queueMicrotask(() => {
      const els = [...waiting].filter((x) => x.isConnected);
      waiting.clear();
      if (els.length) enter(els, offsets("across", false).from, { delay: until(turn.parts), tempo: tempoOf(els[0]!) });
    });
  waiting.add(el);
  return () => void waiting.delete(el);
}
