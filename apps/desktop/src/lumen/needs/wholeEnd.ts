// A box that ends on a whole line (UI night, critics b2 to b4): when what it holds runs past it, its height
// stops at the foot of the last part it shows whole, so no line stands half under its edge, a fade, a pager
// or a footer. The rest is a scroll away (or behind "Read all"); its edge says so with a rule, not a fade
// (`data-whole`, needs.css). Scrolled (`data-scrolled`), it comes to rest with a whole part at its top (the
// sheet snaps to each part's start), so no heading is sliced at the top (the critic b4: the panels of the
// appointments, the dinners, the Spanish plan and the wedding, scrolled to their question); when it all
// fits, no edge fades (`data-fits`).
import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { CUE } from "../theme/layout";
import { inLetters, onLetters } from "../theme/letters";

/** The room left under the last whole part: less than the gap before the next, so none peeks in. */
const AIR = 4;

/** Her words: each paragraph, heading or bullet whole. */
export const PROSE_PARTS = ".prose > :not(ul, ol), .prose li";

/** An opened part's lines: rows, items, steps, stops, tiles and a sum, each whole. */
export const LINE_PARTS = "[data-line], tr, li, h4, h5, h6, p, .lm-ov-stop, .lm-ov-tile, .lm-ov-head, .lm-l-total, .lm-tm-area";

/** Fits `el` to end on a whole part of `parts`, now and as it resizes; answers the undoing. With `cue`,
 *  while parts stand below its end it says so in a line of its own at its foot (`data-more`, needs.css),
 *  the room for it kept under the last whole part: an opened list's last row was hidden under its
 *  footer with no cue (UI night, z- pass: the wedding's eleventh step). `give` runs before each fit, on the
 *  box without its cap: what it makes shorter there needs no cut. */
export function wholeEnd(el: HTMLElement, parts: string, cue?: string, give?: (el: HTMLElement) => void): () => void {
  // the room it has uncapped, read when it or its box resizes
  let room = 0;
  // a resize its own cap caused is not heard: re-fitting it reset the cap, clamped the scroll and cut
  // again, and the decision panel never came to rest (UI night, the final pass: the trip's panel moved
  // every second and no option could be picked)
  let own = 0;
  const cap = (v: string) => {
    if (el.style.maxBlockSize === v) return;
    own += 1;
    el.style.maxBlockSize = v;
    requestAnimationFrame(() => requestAnimationFrame(() => (own -= 1)));
  };
  // the card's size at the last fit: a card the page's layout resized is heard even while its own cap
  // settles, so a card given a new height never keeps the cap of the old (UI night, z- pass: the job
  // ad's draft cut through a line above "Read all")
  const card = el.closest<HTMLElement>(".lm-panel");
  const sizeOf = () => {
    const r = card?.getBoundingClientRect();
    return r ? `${Math.round(r.width)}x${Math.round(r.height)}` : "";
  };
  let seen = "";
  const fit = () => {
    seen = sizeOf();
    el.style.maxBlockSize = "";
    el.removeAttribute("data-whole");
    give?.(el);
    // what it holds fits: no edge fades, so no line stands faded at the foot of a box that has no more
    // (UI night: "Add what you have" faded at the centred panel's foot)
    el.toggleAttribute("data-fits", el.scrollHeight <= el.clientHeight + 1);
    room = el.clientHeight - AIR - (cue ? inLetters(CUE) : 0);
    if (!el.hasAttribute("data-fits")) cut();
    more();
  };
  // the cue stands while parts are below, and goes at the end of the scroll
  const more = () => {
    const below = !!cue && el.hasAttribute("data-whole") && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (below) el.setAttribute("data-more", cue);
    else el.removeAttribute("data-more");
  };
  // the end, where it is scrolled to: the last part whole under its top
  const cut = () => {
    const top = el.getBoundingClientRect().top;
    let end = 0;
    // the first part that does not fit: the air under the last whole one stops at its head
    let next = Infinity;
    for (const part of el.querySelectorAll<HTMLElement>(parts)) {
      const box = part.getBoundingClientRect();
      const foot = box.bottom - top;
      if (box.top < top - 1) continue;
      if (foot <= room && foot > end) end = foot;
      if (foot > room) next = Math.min(next, box.top - top);
    }
    if (end <= 0) return;
    cap(`${Math.floor(Math.max(end, Math.min(end + AIR, next)))}px`);
    el.setAttribute("data-whole", "");
  };
  // scrolled, its top says there is more above with a rule, a whole part under it (UI night: the café's
  // panel, scrolled to its next question, cut her words at a hard top edge)
  const scrolled = () => {
    el.toggleAttribute("data-scrolled", el.scrollTop > 1);
    more();
  };
  fit();
  scrolled();
  el.addEventListener("scroll", scrolled, { passive: true });
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => (own && sizeOf() === seen) || fit());
  // the box it stands in, past any that draws no box of its own (a panel body is display: contents,
  // which a ResizeObserver never hears), and the card, whose room is what it fits
  let box = el.parentElement;
  while (box && getComputedStyle(box).display === "contents") box = box.parentElement;
  ro?.observe(box ?? el);
  if (card && card !== box) ro?.observe(card);
  const letters = onLetters(fit);
  return () => {
    letters();
    ro?.disconnect();
    el.removeEventListener("scroll", scrolled);
    el.style.maxBlockSize = "";
    el.removeAttribute("data-whole");
    el.removeAttribute("data-scrolled");
    el.removeAttribute("data-fits");
    el.removeAttribute("data-more");
  };
}

/** `wholeEnd` on a box React draws, fitted again when `key` changes, and when what it answers is called:
 *  what it holds grew without a new drawing of the box. */
export function useWholeEnd(ref: RefObject<HTMLElement | null>, key: unknown, parts: string | null, give?: (el: HTMLElement) => void): () => void {
  const undo = useRef<(() => void) | undefined>(undefined);
  const fit = useCallback(() => {
    undo.current?.();
    const el = ref.current;
    undo.current = el && parts ? wholeEnd(el, parts, undefined, give) : undefined;
  }, [ref, parts, give]);
  useLayoutEffect(() => {
    fit();
    return () => {
      undo.current?.();
      undo.current = undefined;
    };
  }, [fit, key]);
  return fit;
}
