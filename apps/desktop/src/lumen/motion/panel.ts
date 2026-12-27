// What a panel does on a page that stays: it takes the stage out of its own place and goes back into it, one
// neighbour follows another, and what it waited for comes up in it.

import { useLayers } from "../shell/state";
import { offsets } from "./course";
import { HARDLY, type Left } from "./Leaves";
import { enter, grow, isMoving, leave, settle, shrink } from "./move";
import { tempoOf, TIME } from "./tokens";

const inside = (el: Element, ...parts: string[]) => parts.flatMap((p) => [...el.querySelectorAll<HTMLElement>(`:scope > ${p}`)]);

/** The panel of this id beside `el`, when the two stand on the same grid. */
const beside = (el: Element, id: string | null) => [...(el.parentElement?.children ?? [])].find((x) => x instanceof HTMLElement && id !== null && x.dataset.lmPanel === id && x.dataset.left === undefined) ?? null;

/** Whether `a` stands before `b`: the way from one to the other leads onward. */
const stands = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? "onward" : "before");

/** A panel took the stage, or gave it back. `left` is what it was in the moment before. */
export function changedPlace(el: HTMLElement, left: Left): void {
  const { focused, slot, after } = useLayers.getState();
  const { rect, radius, tempo, rtl, seen, copy } = left;
  if (focused === el.dataset.lmPanel) {
    // open from the first moment, by the page's own address: it comes in with its page, not over the one that goes
    if (seen < HARDLY && isMoving(el)) return;
    const neighbour = beside(el, after);
    const from = slot ?? rect;
    if (neighbour) enter(inside(el, ".lm-ph", ".lm-pb", ".lm-pm"), offsets(stands(neighbour, el), rtl).from, { delay: TIME.step / 2, tempo });
    else if (from.width) grow(el, el.getBoundingClientRect(), from, radius, { tempo });
    else enter([el], offsets("deeper", rtl).from, { tempo });
    return;
  }
  if (!copy) return;
  const next = beside(el, focused);
  if (next) {
    copy.dataset.left = "words";
    return leave(copy, offsets(stands(el, next), rtl).to, { tempo, seen });
  }
  const place = el.getBoundingClientRect();
  if (place.width) shrink(copy, rect, place, radius, { tempo });
  else leave(copy, offsets("back", rtl).to, { tempo, seen });
}

/** What the panel waited for is there. On its way in already, only its words come up; else all of it, for its
 *  ground was an outline until now. */
export function arrived(el: HTMLElement): void {
  const tempo = tempoOf(el);
  const words = inside(el, ".lm-ph", ".lm-pb");
  if (!isMoving(el)) settle([el], [0, 0], { tempo });
  settle(words, [0, 6], { tempo });
}

/** The column of the open panel shows another record, or the figure's own words again. */
export function drilled(el: HTMLElement, record: boolean): void {
  const rtl = getComputedStyle(el).direction === "rtl";
  const [x] = offsets(record ? "onward" : "before", rtl).from;
  settle(record ? [...el.querySelectorAll<HTMLElement>(":scope > .lm-pm > .lm-l2")] : inside(el, ".lm-pm"), [x / 2, 0], { tempo: tempoOf(el) });
}
