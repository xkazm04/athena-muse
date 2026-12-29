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

/**
 * The entries of `row` (`data-rail`, their id) that show as a dot, by `[data-dot]`: from the last on, as many as `box`
 * has no room for, never the current one. Measured in full again whenever the box changes size, letters came late or
 * `key` changes; where nothing can be measured there is none. The page is worked out once when all of them have room and
 * twice when not: how wide each is with its name, and then as a dot; which of them give way is reckoned from that.
 */
export function useDots(box: RefObject<HTMLElement>, row: RefObject<HTMLElement>, key: string): ReadonlySet<string> {
  const [dots, setDots] = useState<ReadonlySet<string>>(NONE);
  useLayoutEffect(() => {
    const [b, r] = [box.current, row.current];
    if (!b || !r || typeof ResizeObserver === "undefined") return;
    let gone = false;
    let had = -1;
    const fit = () => {
      if (gone) return;
      const all = [...r.querySelectorAll<HTMLElement>("[data-rail]")];
      for (const one of all) if (one.hasAttribute("data-dot")) one.removeAttribute("data-dot");
      had = b.clientWidth;
      const edge = r.offsetWidth - r.clientWidth + parseFloat(getComputedStyle(r).paddingInlineStart || "0") * 2;
      // by its children, since a list that is open under one is no part of it
      const ends = [...r.children].map((c) => c.getBoundingClientRect());
      let over = ends.length ? Math.max(...ends.map((e) => e.right)) - Math.min(...ends.map((e) => e.left)) - (had - (edge || 0)) - 1 : 0;
      const next = new Set<string>();
      if (over > 0) {
        const may = all.filter((one) => !one.getAttribute("aria-current")).reverse();
        const named = may.map((one) => one.getBoundingClientRect().width);
        for (const one of may) one.setAttribute("data-dot", "");
        const small = may.map((one) => one.getBoundingClientRect().width);
        may.forEach((one, i) => {
          if (over > 0) next.add(one.dataset.rail!);
          else one.removeAttribute("data-dot");
          over -= named[i]! - small[i]!;
        });
      }
      setDots((was) => (was.size === next.size && [...next].every((id) => was.has(id)) ? was : next));
    };
    fit();
    if (document.fonts?.status === "loading") void document.fonts.ready.then(fit);
    // it calls once by itself as soon as it looks: that size was just measured
    const ro = new ResizeObserver(() => b.clientWidth !== had && fit());
    ro.observe(b);
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, [box, row, key]);
  return dots;
}

const NONE: ReadonlySet<string> = new Set();
