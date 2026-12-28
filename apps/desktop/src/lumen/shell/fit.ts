import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * True when what `row` holds is wider than `box`: its short form stands then, by `[data-compact]` on the row. Measured
 * in full again whenever the box changes size or `key` changes; where nothing can be measured it is never short.
 */
export function useCompact(box: RefObject<HTMLElement>, row: RefObject<HTMLElement>, key: string): boolean {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const [b, r] = [box.current, row.current];
    if (!b || !r || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      r.removeAttribute("data-compact");
      const over = r.scrollWidth > b.clientWidth + 1;
      if (over) r.setAttribute("data-compact", "");
      setCompact(over);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => ro.disconnect();
  }, [box, row, key]);
  return compact;
}

/** How wide what stands in `row` is. By its children, since a list that is open under one is no part of it. */
function across(row: HTMLElement): number {
  const all = [...row.children].map((c) => c.getBoundingClientRect());
  return all.length ? Math.max(...all.map((r) => r.right)) - Math.min(...all.map((r) => r.left)) : 0;
}

/**
 * The entries of `row` (`data-rail`, their id) that show as a dot, by `[data-dot]`: from the last on, as many as `box`
 * has no room for, never the current one. Measured in full again whenever the box changes size, the letters have come
 * or `key` changes; where nothing can be measured there is none.
 */
export function useDots(box: RefObject<HTMLElement>, row: RefObject<HTMLElement>, key: string): ReadonlySet<string> {
  const [dots, setDots] = useState<ReadonlySet<string>>(NONE);
  useLayoutEffect(() => {
    const [b, r] = [box.current, row.current];
    if (!b || !r || typeof ResizeObserver === "undefined") return;
    let gone = false;
    const fit = () => {
      if (gone) return;
      const edge = r.offsetWidth - r.clientWidth + parseFloat(getComputedStyle(r).paddingInlineStart || "0") * 2;
      const room = b.clientWidth - (edge || 0);
      const all = [...r.querySelectorAll<HTMLElement>("[data-rail]")];
      for (const one of all) one.removeAttribute("data-dot");
      const next = new Set<string>();
      for (const one of all.reverse()) {
        if (across(r) <= room + 1) break;
        if (one.getAttribute("aria-current")) continue;
        one.setAttribute("data-dot", "");
        next.add(one.dataset.rail!);
      }
      setDots((was) => (was.size === next.size && [...next].every((id) => was.has(id)) ? was : next));
    };
    fit();
    void document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, [box, row, key]);
  return dots;
}

const NONE: ReadonlySet<string> = new Set();
