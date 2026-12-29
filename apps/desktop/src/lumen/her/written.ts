// Where words stand on her, told to whoever draws her so that what lies behind them steps back: in the first meeting
// (meeting/page/Words.tsx) and in a talk (talk/page/Talk.tsx). Nobody else measures it.

import type { Box } from "../meeting/types";

/** So often it is looked where the words are while they come and move. */
const TELL_MS = 90;
/** After so many looks at the same place nobody looks any more, until something happens: a second and a half, longer
 *  than anything on a page waits before it begins to move. */
const STILL = 17;
/** What moves words without a change in the page. */
const STIRS = ["resize", "scroll", "transitionrun", "transitionend", "animationstart", "animationend"] as const;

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

/** Tells where the words are, each time it is another place. The answer ends it. To look, the browser has to lay out the
 *  page, so it is done only while something moves or has just changed. `always`: some of the words are drawn on a
 *  canvas, and nothing on the page says when they move. */
export function follow(where: () => Box | null, tell: (box: Box | null) => void, always = false): () => void {
  let told = "";
  let same = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const rest = () => {
    clearInterval(timer);
    timer = undefined;
  };
  const look = () => {
    const box = where();
    const now = box ? [box.left, box.top, box.right, box.bottom].map(Math.round).join() : "";
    if (now === told) {
      if (++same >= STILL && !always) rest();
      return;
    }
    same = 0;
    told = now;
    tell(box);
  };
  const stir = () => {
    same = 0;
    timer ??= setInterval(look, TELL_MS);
  };
  const changes = new MutationObserver(stir);
  changes.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  for (const what of STIRS) addEventListener(what, stir, { capture: true, passive: true });
  // letters that came later than the words have another width
  document.fonts?.addEventListener("loadingdone", stir);
  stir();
  return () => {
    rest();
    changes.disconnect();
    for (const what of STIRS) removeEventListener(what, stir, { capture: true });
    document.fonts?.removeEventListener("loadingdone", stir);
  };
}
