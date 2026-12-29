// What moves shows where it came from (ADR NEXT-sp): the parts of a project that stand on both sides of a change are
// marked with the same `data-flies`, and each goes from where it was to where it is.

import { motionStilled } from "../../../ui/look";

export type Places = ReadonlyMap<string, DOMRect>;

const FLIES_MS = 520;
const EASE = "cubic-bezier(0.2, 0.75, 0.15, 1)";
/** A part that was smaller or larger than so many times is not stretched further. */
const MOST = 6;

/** The same part of many projects goes by the project as well, unless it is the one that flies. */
function nameOf(el: HTMLElement, within: Element): string {
  const project = el.closest<HTMLElement>("[data-project]");
  return project && project !== within && within.contains(project) ? `${project.dataset.project} ${el.dataset.flies}` : el.dataset.flies!;
}

export function placesIn(of: Element | null | undefined): Places {
  const all = new Map<string, DOMRect>();
  for (const el of of?.querySelectorAll<HTMLElement>("[data-flies]") ?? []) {
    const box = el.getBoundingClientRect();
    if (box.width && box.height) all.set(nameOf(el, of!), box);
  }
  return all;
}

export function flyFrom(to: Element | null | undefined, from: Places): void {
  if (!to || !from.size || motionStilled()) return;
  for (const el of to.querySelectorAll<HTMLElement>("[data-flies]")) {
    const was = from.get(nameOf(el, to));
    const is = el.getBoundingClientRect();
    if (!was || !is.height || typeof el.animate !== "function") continue;
    // what only moves (`data-flat`) keeps its size
    const size = el.dataset.flat !== undefined ? 1 : Math.max(1 / MOST, Math.min(MOST, was.height / is.height));
    // by the edge a line begins at, so that words of another length do not jump
    const end = getComputedStyle(el).direction === "rtl";
    const [x, y] = [end ? was.right - is.right : was.left - is.left, was.top - is.top];
    el.animate([{ transformOrigin: end ? "100% 0" : "0 0", transform: `translate(${x}px, ${y}px) scale(${size})`, opacity: 0.6 }, { transformOrigin: end ? "100% 0" : "0 0", transform: "none", opacity: 1 }], { duration: FLIES_MS, easing: EASE });
  }
}
