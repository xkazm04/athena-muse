// @vitest-environment node
// A project's own tint (palettes.css, the differences track): on a project's stages the accents are the
// project's, from its hue, as the prototype tints each project. This holds the tint to legibility at every
// hue, in every palette: the accent, the second accent and the ink set on the accent read at least as well
// as the palette's own accent does today, up to AAA (7:1). Contrast is WCAG 2's, on each of the palette's
// backgrounds.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../theme/palettes.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list is exactly `selectors`, later ones over earlier. */
function rule(...selectors: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = m[1]!.split(",").map((s) => s.trim());
    if (list.length !== selectors.length || !selectors.every((s, i) => list[i] === s)) continue;
    for (const d of m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  }
  return out;
}

type RGB = [number, number, number];
const hex = (v: string): RGB => {
  const m = /^#([0-9a-f]{6})$/i.exec(v.trim());
  if (!m) throw new Error(`not a six-digit colour: ${v}`);
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255) as RGB;
};
const hsl = (h: number, s: number, l: number): RGB => {
  h = ((h % 360) + 360) % 360;
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
};
const lum = (c: RGB) => {
  const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
};
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** A tint token as a function of the hue: `hsl(var(--lm-hue, N) S% L%)`, or with `calc(... + OFF)`. */
function tint(value: string | undefined): (hue: number) => RGB {
  const m = /^hsl\((?:calc\()?var\(--lm-hue(?:, \d+)?\)(?: \+ (\d+)\))? (\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%\)$/.exec(value ?? "");
  expect(m, `a tint from the hue: ${value}`).toBeTruthy();
  const [, off, s, l] = m!;
  return (hue) => hsl(hue + Number(off ?? 0), Number(s), Number(l));
}

const BASE = rule("[data-lumen]");
const PALETTES = {
  lumen: { own: BASE, tint: rule("[data-lumen][data-tint]"), on: [] as string[] },
  pearl: { own: { ...BASE, ...rule('[data-lumen][data-palette="pearl"]') }, tint: rule('[data-lumen][data-palette="pearl"][data-tint]'), on: ["--lm-raised"] },
  dune: { own: { ...BASE, ...rule('[data-lumen][data-palette="dune"]') }, tint: rule('[data-lumen][data-palette="dune"][data-tint]'), on: [] as string[] },
};
const AAA = 7;
const HUES = Array.from({ length: 360 }, (_, h) => h);

describe("a project's tint", () => {
  it.each(Object.entries(PALETTES))("reads at every hue in %s at least as well as its own accent, up to AAA", (_name, p) => {
    const grounds = ["--lm-bg", "--lm-bg2", ...p.on].map((k) => hex(p.own[k]!));
    const today = Math.min(...grounds.map((g) => contrast(hex(p.own["--lm-a1"]!), g)));
    const floor = Math.min(AAA, today);
    const onA1 = hex(p.own["--lm-on-a1"]!);
    for (const token of ["--lm-tint", "--lm-tint-2"]) {
      const of = tint(p.tint[token]);
      let worst = Infinity;
      for (const h of HUES) {
        for (const g of grounds) worst = Math.min(worst, contrast(of(h), g));
        worst = Math.min(worst, contrast(onA1, of(h))); // a step's number, a primary button's words
      }
      expect(worst, `${token}: the lowest contrast over 360 hues against ${floor.toFixed(2)}`).toBeGreaterThanOrEqual(floor);
    }
    // the deep tone is the aurora's glow, never text, but it is still the project's hue
    tint(p.tint["--lm-tint-deep"]);
  });

  it("keeps Lumen at AAA and Pearl above its bronze, as measured", () => {
    const worst = (p: (typeof PALETTES)[keyof typeof PALETTES], extra: string[] = []) => {
      const of = tint(p.tint["--lm-tint"]);
      const grounds = ["--lm-bg", "--lm-bg2", ...extra].map((k) => hex(p.own[k]!));
      return Math.min(...HUES.flatMap((h) => grounds.map((g) => contrast(of(h), g))));
    };
    expect(worst(PALETTES.lumen)).toBeGreaterThan(7.3); // 7.38 at hue 240
    expect(worst(PALETTES.pearl, ["--lm-raised"])).toBeGreaterThan(4.82); // 4.86; bronze: 4.82 on --lm-bg, 4.40 on --lm-bg2
  });

  it("gives the frame the project's accents on its stages, as tokens", () => {
    const frame = rule("[data-lumen][data-tint]");
    expect(frame["--lm-a1"]).toBe("var(--lm-tint)");
    expect(frame["--lm-a2"]).toBe("var(--lm-tint-2)");
    expect(frame["--lm-a3"]).toBe("var(--lm-tint-deep)");
    // Lumen's primary button is its accent; Pearl's stays sea teal and Dune's gold
    expect(rule('[data-lumen][data-palette="lumen"][data-tint]')["--lm-primary-bg"]).toBe("var(--lm-tint)");
    // the bar's dots keep their own colour (the owner kept them as they are)
    expect(rule("[data-lumen] [data-hue]")["--lm-project"]).toBe("hsl(var(--lm-hue, 200) 85% 70%)");
  });

  it("names the prototype's five tints as hues the tint reads", () => {
    // Relay #5be7ff, Eldervale #ffb867, Papertrail #b69cff, Forma #ff8fb1, Vinohrady #b9f27c (lumen/scenes)
    const of = tint(PALETTES.lumen.tint["--lm-tint"]);
    const bg = hex(BASE["--lm-bg"]!);
    for (const hue of [189, 32, 256, 342, 89]) expect(contrast(of(hue), bg)).toBeGreaterThanOrEqual(AAA);
  });
});
