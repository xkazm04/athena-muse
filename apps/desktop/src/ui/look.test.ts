import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyLook, DEFAULT_LOOK, motionStilled, TYPE_SCALES } from "./look";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const sizes = (css: string) =>
  Object.fromEntries([...css.matchAll(/--fs-(\w+): (\d+)px/g)].map((m) => [m[1]!, Number(m[2])]));

afterEach(() => {
  for (const a of ["data-theme", "data-type-scale", "data-motion", "data-palette"]) {
    document.documentElement.removeAttribute(a);
  }
});

describe("the look", () => {
  it("paints the text size and the motion, and light or dark by the palette (ADR 0225)", () => {
    applyLook({ ...DEFAULT_LOOK, palette: "pearl", type_scale: "large", motion: "calm" });
    const root = document.documentElement;
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.getAttribute("data-type-scale")).toBe("large");
    expect(root.getAttribute("data-motion")).toBe("calm");
    expect(motionStilled()).toBe(true);
    applyLook(null);
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(root.getAttribute("data-motion")).toBe("system");
  });

  it("paints the palette (ADR 0082); a look without one paints Lumen", () => {
    applyLook({ ...DEFAULT_LOOK, palette: "dune" });
    expect(document.documentElement.getAttribute("data-palette")).toBe("dune");
    applyLook(null);
    expect(document.documentElement.getAttribute("data-palette")).toBe("lumen");
  });

  it.each([
    ["large", [14, 15, 17, 20, 26, 34, 42, 50]],
    ["largest", [16, 17, 19, 22, 29, 38, 46, 54]],
  ])("%s raises every step of the theme's sizes, headings too", (step, px) => {
    const base = sizes(read("../theme/tokens.css"));
    const css = read("./look.css");
    const raised = sizes(css.slice(css.indexOf(`[data-type-scale="${step}"]`)).split("}")[0]!);
    expect(Object.keys(raised)).toEqual(["xs", "sm", "md", "lg", "xl", "2xl", "title", "display"]);
    expect(Object.values(raised)).toEqual(px);
    for (const [name, value] of Object.entries(raised)) expect(value).toBeGreaterThan(base[name]!);
  });

  it("paints the third text size", () => {
    applyLook({ ...DEFAULT_LOOK, type_scale: "largest" });
    expect(document.documentElement.getAttribute("data-type-scale")).toBe("largest");
    expect(TYPE_SCALES).toEqual(["standard", "large", "largest"]);
  });

  it("calm stills every animation and transition, as reduced motion does", () => {
    const css = read("./look.css");
    expect(css).toContain(':root[data-motion="calm"] *');
    expect(css).toContain("animation: none !important");
    expect(css).toContain("transition: none !important");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
