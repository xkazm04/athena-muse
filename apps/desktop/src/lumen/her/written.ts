// Where words stand on her, told to whoever draws her so that what lies behind them steps back: in the first meeting
// (meeting/page/Words.tsx) and in a talk (talk/page/Talk.tsx). Nobody else measures it.

import type { Box } from "../meeting/types";

/** So often it is looked where the words are: they move while they come. */
const TELL_MS = 90;

export const joined = (a: Box | null, b: Box | null): Box | null =>
  a && b
    ? { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }
    : (a ?? b);

/** What of an element is really written on, in points of the window. */
export function written(el: HTMLElement | null): Box | null {
  if (!el?.textContent) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  const { left, top, right, bottom } = range.getBoundingClientRect();
  return right > left ? { left, top, right, bottom } : null;
}

/** Tells where the words are, each time it is another place. The answer ends it. */
export function follow(where: () => Box | null, tell: (box: Box | null) => void): () => void {
  let told = "";
  const timer = setInterval(() => {
    const box = where();
    const now = box ? [box.left, box.top, box.right, box.bottom].map(Math.round).join() : "";
    if (now === told) return;
    told = now;
    tell(box);
  }, TELL_MS);
  return () => clearInterval(timer);
}
