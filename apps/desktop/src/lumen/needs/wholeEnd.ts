// A box that ends on a whole line (UI night, critics b2 and b3): when what it holds runs past it, its height
// stops at the foot of the last part it shows whole, so no line stands half under its edge, a fade, a pager
// or a footer. The rest is a scroll away (or behind "Read all"); its edge says so with a rule, not a fade
// (`data-whole`, needs.css), and scrolled, its top fades (`data-scrolled`); when it all fits, no edge
// fades (`data-fits`).
import { useLayoutEffect, type RefObject } from "react";

/** The room left under the last whole part: less than the gap before the next, so none peeks in. */
const AIR = 4;

/** Her words: each paragraph, heading or bullet whole. */
export const PROSE_PARTS = ".prose > :not(ul, ol), .prose li";

/** An opened part's lines: rows, items, steps, stops, tiles and a sum, each whole. */
export const LINE_PARTS = "[data-line], tr, li, h4, h5, h6, p, .lm-ov-stop, .lm-ov-tile, .lm-ov-head, .lm-l-total, .lm-tm-area";

/** Fits `el` to end on a whole part of `parts`, now and as it resizes; answers the undoing. */
export function wholeEnd(el: HTMLElement, parts: string): () => void {
  const fit = () => {
    el.style.maxBlockSize = "";
    el.removeAttribute("data-whole");
    // what it holds fits: no edge fades, so no line stands faded at the foot of a box that has no more
    // (UI night: "Add what you have" faded at the centred panel's foot)
    el.toggleAttribute("data-fits", el.scrollHeight <= el.clientHeight + 1);
    if (el.hasAttribute("data-fits")) return;
    const top = el.getBoundingClientRect().top - el.scrollTop;
    const room = el.clientHeight - AIR;
    let end = 0;
    // the first part that does not fit: the air under the last whole one stops at its head
    let next = Infinity;
    for (const part of el.querySelectorAll<HTMLElement>(parts)) {
      const box = part.getBoundingClientRect();
      const foot = box.bottom - top;
      if (foot <= room && foot > end) end = foot;
      if (foot > room) next = Math.min(next, box.top - top);
    }
    if (end <= 0) return;
    el.style.maxBlockSize = `${Math.floor(Math.max(end, Math.min(end + AIR, next)))}px`;
    el.setAttribute("data-whole", "");
  };
  // scrolled, its top says there is more above with a fade, as a list's edge does (UI night: the café's
  // panel, scrolled to its next question, cut her words at a hard top edge)
  const scrolled = () => el.toggleAttribute("data-scrolled", el.scrollTop > 1);
  fit();
  scrolled();
  el.addEventListener("scroll", scrolled, { passive: true });
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
  // the box it stands in, past any that draws no box of its own (a panel body is display: contents,
  // which a ResizeObserver never hears), and the card, whose room is what it fits
  let box = el.parentElement;
  while (box && getComputedStyle(box).display === "contents") box = box.parentElement;
  ro?.observe(box ?? el);
  const card = el.closest<HTMLElement>(".lm-panel");
  if (card && card !== box) ro?.observe(card);
  return () => {
    ro?.disconnect();
    el.removeEventListener("scroll", scrolled);
    el.style.maxBlockSize = "";
    el.removeAttribute("data-whole");
    el.removeAttribute("data-scrolled");
    el.removeAttribute("data-fits");
  };
}

/** `wholeEnd` on a box React draws, fitted again when `key` changes. */
export function useWholeEnd(ref: RefObject<HTMLElement | null>, key: unknown, parts: string | null): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return el && parts ? wholeEnd(el, parts) : undefined;
  }, [ref, key, parts]);
}
