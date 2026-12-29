// Where Athena's answer stands: beside what it changed, where it covers the least. The page alone knows what stands there; it is
// told how large the answer is and gives a place back, and nothing else (`spot` in the frame's bridge.js).

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { Lit } from "./frame/Frame";

export interface Size {
  w: number;
  h: number;
}
export interface Place extends Size {
  x: number;
  y: number;
}
/** After what changed is laid in and the answer stands; the page may still be drawing itself the first time. */
const SIGHT_MS = [350, 2500];

const free = (e: HTMLElement) => {
  e.removeAttribute("data-beside");
  for (const p of ["inset-block", "inset-inline", "inline-size"]) e.style.removeProperty(p);
};
const heights = (e: HTMLElement) => [...e.children].map((c) => c.getBoundingClientRect()).filter((r) => r.height > 0);

/** Asks the page for a place whenever something was laid in (`fresh`), the answer gets longer or the window another size, and
 *  puts the box there. */
export function useBeside(box: RefObject<HTMLDivElement | null>, sight: RefObject<((until: number, answer?: Size) => void) | null>, fresh: { rows: readonly unknown[] } | undefined, lit: Lit | null): void {
  const at = lit?.seen ? lit.at : undefined, laid = useRef<Place | undefined>(undefined);
  const lay = useCallback(() => {
    const e = box.current, within = e?.parentElement?.getBoundingClientRect(), to = laid.current;
    if (!e || !within) return;
    free(e);
    if (!to) return;
    const start = getComputedStyle(e).direction === "rtl" ? within.right - to.x - to.w : to.x - within.left;
    e.setAttribute("data-beside", "");
    e.style.setProperty("inset-block", `${to.y - within.top}px auto`);
    e.style.setProperty("inset-inline", `${start}px auto`);
    e.style.setProperty("inline-size", `${to.w}px`);
  }, [box]);
  useLayoutEffect(() => {
    laid.current = at;
    lay();
  }, [at, lay]);
  useEffect(() => {
    const e = box.current;
    if (!e || !fresh?.rows.length) return;
    let was = 0;
    const ask = () => {
      // how large it is with all the room it wants, and how far down it may reach
      free(e);
      const foot = (document.querySelector(".lm-dock")?.getBoundingClientRect().top ?? 0) - 8, all = heights(e);
      const size = all.length ? { w: Math.ceil(Math.max(...all.map((r) => r.width))), h: Math.ceil(Math.max(...all.map((r) => r.bottom)) - Math.min(...all.map((r) => r.top))) } : undefined;
      lay();
      was = heights(e).reduce((n, r) => n + r.height, 0);
      sight.current?.(foot > 80 ? foot : e.getBoundingClientRect().bottom, size);
    };
    const tries = SIGHT_MS.map((ms) => setTimeout(ask, ms));
    const again = () => ask();
    const grows = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (was && Math.abs(heights(e).reduce((n, r) => n + r.height, 0) - was) > 4) ask();
    });
    for (const c of e.children) grows?.observe(c);
    addEventListener("resize", again);
    return () => {
      tries.forEach(clearTimeout);
      grows?.disconnect();
      removeEventListener("resize", again);
    };
  }, [box, sight, fresh, lay]);
}
