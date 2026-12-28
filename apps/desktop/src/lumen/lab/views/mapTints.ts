// The page's own colours as a canvas takes them, read again when the person changes the look.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Tints } from "./mapPaint";

export interface Colours {
  tints: () => Tints;
  /** An area's colour by its hue; the ink's own for what belongs to none. */
  of: (hue: number | null) => string;
  /** Changes with the look. */
  turn: number;
}

/** `probe`: an element inside the map that wears a hue. */
export function useColours(probe: RefObject<HTMLElement>): Colours {
  const [turn, setTurn] = useState(0);
  const known = useRef<{ tints: Tints | null; hues: Map<number | null, string> }>({ tints: null, hues: new Map() });
  useEffect(() => {
    const frame = probe.current?.closest("[data-lumen]");
    if (!frame || typeof MutationObserver === "undefined") return;
    const said = () => {
      const css = getComputedStyle(probe.current ?? frame);
      return ["--lm-ink", "--lm-ink3", "--lm-bad", "--lm-a1", "--lm-project"].map((name) => css.getPropertyValue(name)).join() + css.colorScheme;
    };
    let was = said();
    const see = new MutationObserver(() => {
      const now = said();
      if (now === was) return;
      was = now;
      known.current = { tints: null, hues: new Map() };
      setTurn((n) => n + 1);
    });
    for (const el of new Set([frame, document.documentElement])) see.observe(el, { attributes: true, attributeFilter: ["data-palette", "data-theme", "data-tint", "class", "style"] });
    return () => see.disconnect();
  }, [probe]);
  const tints = useCallback((): Tints => {
    const el = probe.current;
    if (known.current.tints || !el) return known.current.tints ?? { ink: "#888", root: "#888", bad: "#888", accent: "#888", day: false };
    const css = getComputedStyle(el);
    const of = (name: string) => css.getPropertyValue(name).trim() || "#888";
    const day = css.colorScheme.includes("light");
    // white on the dark is light; black on the bright would be a stain
    return (known.current.tints = { ink: of("--lm-ink"), root: of(day ? "--lm-ink3" : "--lm-ink"), bad: of("--lm-bad"), accent: of("--lm-a1"), day });
  }, [probe]);
  const of = useCallback(
    (hue: number | null): string => {
      const { hues } = known.current;
      const el = probe.current;
      if (hues.has(hue) || !el) return hues.get(hue) ?? "#888";
      const css = getComputedStyle(el);
      if (hue !== null) el.style.setProperty("--lm-hue", String(hue));
      hues.set(hue, css.getPropertyValue(hue === null ? "--lm-ink3" : "--lm-project").trim() || "#888");
      return hues.get(hue)!;
    },
    [probe],
  );
  return useMemo(() => ({ tints, of, turn }), [tints, of, turn]);
}
