// @vitest-environment node
// The three layers of colour (ADR 0127, theme/palettes.css). The palette alone decides ground, ink and what a colour
// means; the person's colour is the accent, her form is the light behind everything. So the two layers may name the
// properties listed here and no others, the accent reads on every ground at every hue, and no form's light takes a word
// away from the page. Contrast is WCAG 2's.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AMBER, TONES, signOf } from "../avatar/tones";
import { HUES as NAMED, OWN_HUE } from "../avatar/wheel";
import { LIGHT_OF } from "../meeting/lights";
import type { Palette } from "../theme/palette";

const css = readFileSync(fileURLToPath(new URL("../theme/palettes.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (m[1]!.trim() === selector) for (const d of m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  return out;
}

const PALETTES: Palette[] = ["lumen", "pearl", "dune"];
const at = (p: Palette, layer = "") => (p === "lumen" ? `[data-lumen]${layer}` : `[data-lumen][data-palette="${p}"]${layer}`);
/** A palette's own values, with a layer over them. */
const worn = (p: Palette, layer: string) => ({ ...rule("[data-lumen]"), ...rule(at(p)), ...rule(at("lumen", layer)), ...rule(at(p, layer)) });
const HUES = Array.from({ length: 360 }, (_, h) => h);

type RGB = [number, number, number];
const hex = (v: string): RGB => {
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) throw new Error(`not a six-digit colour: ${v}`);
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255) as RGB;
};
/** A colour of the OKLCH wheel on this screen: what lies outside of it is cut off, as the browser does. */
const oklch = (l: number, c: number, h: number): RGB => {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const [x, y, z] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3) as RGB;
  const lin = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  return lin.map((v) => Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))) as RGB;
};
const lum = (c: RGB) => {
  const [r, g, b] = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const ACCENT = /^oklch\(([\d.]+) ([\d.]+) (?:calc\()?var\(--lm-own-hue, \d+\)(?: \+ (\d+)\))?\)$/;
function accent(value: string | undefined): (hue: number) => RGB {
  const m = ACCENT.exec(value ?? "");
  expect(m, `the person's colour from the hue: ${value}`).toBeTruthy();
  return (hue) => oklch(Number(m![1]), Number(m![2]), hue + Number(m![3] ?? 0));
}
const LIGHT = /^oklch\(([\d.]+) calc\(([\d.]+) \* var\(--lm-her-c, 1\)\) var\(--lm-her-([123]), \d+\) \/ ([\d.]+)\)$/;

describe("the person's own colour", () => {
  it("is the accent, and names nothing else", () => {
    const may = ["--lm-a1", "--lm-a2", "--lm-own", "--lm-own-2", "--lm-primary-bg", "--lm-send-bg"];
    for (const p of PALETTES) for (const name of Object.keys(rule(at(p, "[data-accent]")))) expect(may, `${p}: ${name}`).toContain(name);
  });

  it.each(PALETTES)("reads at every hue in %s, as words on the ground and under words on a button", (p) => {
    const v = worn(p, "[data-accent]");
    const grounds = ["--lm-bg", "--lm-bg2"].map((k) => hex(v[k]!));
    for (const token of ["--lm-own", "--lm-own-2"]) {
      const of = accent(v[token]);
      for (const hue of HUES) for (const g of grounds) expect(contrast(of(hue), g), `${token} at ${hue}`).toBeGreaterThanOrEqual(4.5);
    }
    const own = accent(v["--lm-own"]);
    for (const ink of ["--lm-on-a1", "--lm-primary-ink", "--lm-send-ink"]) for (const hue of HUES) expect(contrast(own(hue), hex(v[ink]!)), `${ink} at ${hue}`).toBeGreaterThanOrEqual(4.5);
  });

  it("offers hues far enough apart to be told from each other, and rests where the palette's own is", () => {
    const hues = NAMED.map((h) => h.hue);
    hues.forEach((h, i) => expect((hues[(i + 1) % hues.length]! - h + 360) % 360).toBeGreaterThanOrEqual(30));
    for (const p of PALETTES) {
      const own = hex(worn(p, "")["--lm-own-default"]!);
      const near = oklch(p === "pearl" ? 0.476 : p === "dune" ? 0.808 : 0.861, p === "pearl" ? 0.08 : p === "dune" ? 0.087 : 0.123, OWN_HUE[p]);
      own.forEach((x, i) => expect(Math.abs(x - near[i]!), p).toBeLessThan(0.02));
    }
  });
});

describe("the light of her form", () => {
  it("is what lies behind the page, and names nothing else", () => {
    const may = ["--lm-aurora-1", "--lm-aurora-2", "--lm-aurora-3", "--lm-dots", "--lm-scroll", "--lm-scroll-hover", "--lm-mt-her", "--lm-mt-her-1", "--lm-mt-her-2"];
    for (const p of PALETTES) expect(Object.keys(rule(at(p, "[data-her]"))).sort(), p).toEqual([...may].sort());
  });

  const strength = (v: string | undefined, name: string) => {
    const m = new RegExp(`^oklch\\(([\\d.]+) calc\\(([\\d.]+) \\* var\\(--lm-${name}-c, 1\\)\\) var\\(--lm-${name}(?:-[12])?, \\d+\\)(?: / ([\\d.]+))?\\)$`).exec(v ?? "");
    expect(m, String(v)).toBeTruthy();
    return m!.slice(1).map(Number) as [l: number, c: number, alpha: number];
  };

  it.each(PALETTES)("leaves every word on the map of a design readable in %s, and what is hers there is seen and never amber", (p) => {
    const v = worn(p, "[data-her]");
    const ground = hex(v["--lm-mt-bg"]!);
    const [sl, sc] = strength(v["--lm-mt-her"], "her-sign");
    const glass = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(v["--lm-mt-dim"]!)!.slice(1).map(Number);
    for (const [form, tones] of Object.entries(TONES)) {
      const tone = tones[LIGHT_OF[p]];
      const [hue, coloured] = signOf(tone);
      expect(coloured === 0 || hue < AMBER.from || hue > AMBER.to, `${form}: ${hue}`).toBe(true);
      expect(contrast(oklch(sl, sc * coloured, hue), ground), `sign of ${form}`).toBeGreaterThanOrEqual(3);
      for (const n of [1, 2] as const) {
        const [l, c, alpha] = strength(v[`--lm-mt-her-${n}`], "her");
        const lit = oklch(l, c * tone[3], tone[n - 1]!).map((x, i) => x * alpha + ground[i]! * (1 - alpha)) as RGB;
        for (const ink of ["--lm-mt-ink", "--lm-mt-hot"]) expect(contrast(hex(v[ink]!), lit), `${ink}: ${form}`).toBeGreaterThanOrEqual(7);
        const dim = [0, 1, 2].map((i) => (glass[i]! / 255) * glass[3]! + lit[i]! * (1 - glass[3]!)) as RGB;
        expect(contrast(dim, lit), `dim: ${form}, light ${n}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(PALETTES)("takes no word away in %s, whoever she is", (p) => {
    const v = worn(p, "[data-her]");
    const ground = hex(v["--lm-bg"]!);
    const share = Number(v["--lm-aurora-opacity"]);
    // where each of the three lights is brightest, with nothing over it: worse than any place on the page
    const mixed = (light: RGB, alpha: number): RGB =>
      ground.map((g, i) => {
        const over = v["--lm-aurora-blend"] === "multiply" ? g * light[i]! : 1 - (1 - g) * (1 - light[i]!);
        return g + (over - g) * alpha * share;
      }) as RGB;
    for (const [form, tones] of Object.entries(TONES)) {
      const [h1, h2, h3, strength] = tones[LIGHT_OF[p]];
      for (const n of [1, 2, 3] as const) {
        const m = LIGHT.exec(v[`--lm-aurora-${n}`]!);
        expect(m, `aurora ${n}: ${v[`--lm-aurora-${n}`]}`).toBeTruthy();
        const lit = mixed(oklch(Number(m![1]), Number(m![2]) * strength, [h1, h2, h3][n - 1]!), Number(m![4]));
        expect(contrast(hex(v["--lm-ink"]!), lit), `${form}, light ${n}`).toBeGreaterThanOrEqual(7);
        for (const ink of ["--lm-ink2", "--lm-ink3"]) expect(contrast(hex(v[ink]!), lit), `${ink}: ${form}, light ${n}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
