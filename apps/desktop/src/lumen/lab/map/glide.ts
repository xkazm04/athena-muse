// What finds another place glides there: tidying up, a step back, and what makes way. What the hand itself moved stands
// where it was let go. Only what is drawn over the place is moved, never the place itself.

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import type { Spot } from "../../canvas/types";
import type { Arrangement } from "./look";
import { HEART } from "./place";

/** Ms from the old place to the new one. */
export const GLIDE = 480;
const EASE = "cubic-bezier(0.3, 0, 0.1, 1)";

const placesIn = (at: Arrangement): Map<string, Spot> => new Map<string, Spot>([[HEART, at.heart], ...at.boxes, ...[...at.areas].map(([id, a]) => [id, a.head] as [string, Spot])]);

export function useGlide(root: RefObject<HTMLElement>, canvas: RefObject<CanvasApi | null>, at: Arrangement, look: string, still: boolean, flip = false) {
  const was = useRef({ at, look, places: placesIn(at) });
  const running = useRef<Animation[]>([]);
  /** The next change was made by the hand: it stands there already. */
  const own = useRef(false);
  const stop = useCallback(() => {
    for (const a of running.current) a.cancel();
    running.current = [];
  }, []);
  useLayoutEffect(() => {
    const before = was.current;
    if (before.at === at) return;
    const places = placesIn(at);
    was.current = { at, look, places };
    const by = own.current;
    own.current = false;
    if (by || still || before.look !== look || !root.current?.animate) return;
    const z = canvas.current?.camera().z ?? 1;
    const ways: [HTMLElement, number, number][] = [];
    for (const el of root.current.querySelectorAll<HTMLElement>("[data-thing], [data-area], [data-heart]")) {
      const id = el.dataset.thing ?? el.dataset.area ?? HEART;
      const [a, b] = [before.places.get(id), places.get(id)];
      if (!a || !b || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1) continue;
      // a name keeps its own size on the screen: its way is one on the screen
      const k = el.dataset.area ? z : 1;
      ways.push([el, (a.x - b.x) * k * (flip && el.dataset.area ? -1 : 1), (a.y - b.y) * k]);
    }
    if (!ways.length) return;
    stop();
    running.current = ways.map(([el, x, y]) => el.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration: GLIDE, easing: EASE }));
    // the lines are drawn for where things will stand: they come as those arrive; when only a name moves they stay
    if (ways.some(([el]) => !el.dataset.area))
      for (const el of root.current.querySelectorAll<HTMLElement>(".lm-cv__world > :not([data-thing], [data-heart])")) running.current.push(el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: GLIDE }));
    canvas.current?.slid(GLIDE);
  }, [at, look, still, flip, root, canvas, stop]);
  return { byHand: useCallback(() => void (own.current = true), []), stop };
}
