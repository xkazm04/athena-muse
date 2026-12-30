// The colours of the round tree, read from the sheet: a canvas knows no variables. Read anew when the look changes.

import { useEffect, useState, type RefObject } from "react";

export interface Colors {
  bg: string;
  ink: string;
  dim: string;
  you: string;
  cool: string;
  hot: string;
  bad: string;
  font: string;
  /** By an area's hue: its lines, and its name. */
  line: (hue: number) => string;
  name: (hue: number) => string;
}

export function readColors(root: HTMLElement): Colors {
  const probe = document.createElement("i");
  probe.dataset["areaHue"] = "";
  probe.hidden = true;
  const had = new Map<string, string>();
  const get = (v: string, hue = 0): string => {
    const key = `${v}${hue}`;
    const known = had.get(key);
    if (known !== undefined) return known;
    root.append(probe);
    probe.style.setProperty("--lm-hue", String(hue));
    probe.style.color = `var(${v})`;
    const color = getComputedStyle(probe).color;
    probe.remove();
    had.set(key, color);
    return color;
  };
  return {
    bg: get("--lm-mt-bg"),
    ink: get("--lm-mt-ink"),
    dim: get("--lm-mt-dim"),
    you: get("--lm-mt-you"),
    cool: get("--lm-mt-cool"),
    hot: get("--lm-mt-hot"),
    bad: get("--lm-mt-bad"),
    font: getComputedStyle(root).fontFamily,
    line: (hue) => get("--lm-mt-area", hue),
    name: (hue) => get("--lm-mt-area-name", hue),
  };
}

export function useColors(root: RefObject<HTMLElement | null>): Colors | null {
  const [colors, setColors] = useState<Colors | null>(null);
  useEffect(() => {
    const read = () => root.current && setColors(readColors(root.current));
    read();
    if (typeof MutationObserver === "undefined") return;
    const seen = new MutationObserver(read);
    const attributeFilter = ["data-palette", "data-theme", "data-type-scale", "dir"];
    seen.observe(document.documentElement, { attributes: true, attributeFilter });
    const lumen = root.current?.closest("[data-lumen]");
    if (lumen) seen.observe(lumen, { attributes: true, attributeFilter });
    return () => seen.disconnect();
  }, [root]);
  return colors;
}
