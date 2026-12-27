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
