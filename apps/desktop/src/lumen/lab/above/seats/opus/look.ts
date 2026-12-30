// What the canvas needs to know of the window: its colours, its letters, its size. Read anew when the look changes.

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { Letters, Level } from "./lay";
import { fontOf, type Colors } from "./draw";

function readColors(root: HTMLElement, areas: readonly (readonly [number, number])[]): Colors {
  const probe = document.createElement("i");
  probe.dataset["areaHue"] = "";
  root.append(probe);
  const get = (v: string): string => {
    probe.style.color = `var(${v})`;
    return getComputedStyle(probe).color;
  };
  const of = new Map(areas.map(([i, hue]) => {
    probe.style.setProperty("--lm-hue", String(hue));
    return [i, { line: get("--lm-mt-area"), hot: get("--lm-mt-area-hot"), name: get("--lm-mt-area-name") }] as const;
  }));
  const out: Colors = {
    bg: get("--lm-mt-bg"), ink: get("--lm-mt-ink"), dim: get("--lm-mt-dim"), faint: get("--lm-mt-dim"), cool: get("--lm-mt-cool"), hot: get("--lm-mt-hot"), you: get("--lm-mt-you"), bad: get("--lm-mt-bad"), her: get("--lm-mt-her"),
    font: getComputedStyle(root).fontFamily,
    day: root.closest("[data-lumen]")?.getAttribute("data-palette") === "pearl",
    areas: of,
  };
  probe.remove();
  return out;
}

function readLetters(root: HTMLElement): Letters {
  // the person's size of letters: every step of the app's own scale is a multiple of this one
  const scale = Math.max(1, (Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs-sm")) || 13) / 13);
  const face = getComputedStyle(root).fontFamily;
  const ctx = document.createElement("canvas").getContext("2d");
  const had = new Map<string, number>();
  let font = "";
  return {
    scale,
    measure: (text: string, level: Level, strong: boolean) => {
      const want = fontOf(level, strong, scale, face);
      const key = `${level}${strong ? "s" : ""}|${text}`;
      const known = had.get(key);
      if (known !== undefined) return known;
      if (!ctx) return text.length * 7.4 * scale;
      if (want !== font) ctx.font = font = want;
      const w = ctx.measureText(text).width;
      had.set(key, w);
      return w;
    },
  };
}

export interface Look {
  colors: Colors;
  letters: Letters;
  flip: boolean;
}
export function useLook(root: RefObject<HTMLElement | null>, areas: readonly (readonly [number, number])[]): { look: Look | null; size: { w: number; h: number } } {
  const [look, setLook] = useState<Look | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const read = useCallback(() => {
    const el = root.current;
    if (el) setLook({ colors: readColors(el, areas), letters: readLetters(el), flip: getComputedStyle(el).direction === "rtl" });
  }, [root, areas]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = (): void => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    read();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [root, read]);
  useEffect(() => {
    // the face may arrive after the page: everything was measured in another one
    let on = true;
    if (document.fonts.status !== "loaded") void document.fonts.ready.then(() => on && read());
    const seen = new MutationObserver(read);
    const attributeFilter = ["data-palette", "data-type-scale", "data-theme", "dir", "data-presence"];
    seen.observe(document.documentElement, { attributes: true, attributeFilter });
    const lumen = root.current?.closest("[data-lumen]");
    if (lumen) seen.observe(lumen, { attributes: true, attributeFilter });
    return () => {
      on = false;
      seen.disconnect();
    };
  }, [root, read]);
  return { look, size };
}
