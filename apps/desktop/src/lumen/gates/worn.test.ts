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
import type { AthenaForm } from "../meeting/types";
import type { Palette } from "../theme/palette";
import { apart, colourOf, on, type RGB as Seen, wearing } from "../../testing/sheets";
import { worn as wornBy } from "../avatar/worn";
import type { Accent } from "../prefs";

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
    const may = ["--lm-a1", "--lm-a2", "--lm-own", "--lm-own-2", "--lm-primary-bg", "--lm-send-bg", "--lm-quiet-hue", "--lm-quiet-c"];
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
    // the hue of what is quiet in a drawing is said once, for every palette (ADR 0206)
    const once = ["--lm-quiet-hue", "--lm-quiet-c"];
    for (const p of PALETTES) expect(Object.keys(rule(at(p, "[data-her]"))).sort(), p).toEqual([...may, ...(p === "lumen" ? once : [])].sort());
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

describe("the quiet tones of a drawn scene", () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
  const [palettes, devices, projects] = [read("../theme/palettes.css"), read("../places/devices/devices.css"), read("../places/projects/projects.css")];
  /** What a token comes to on the page of the devices, on the frame as the shell wears it. */
  const seen = (palette: Palette, form: AthenaForm, accent: Accent) => {
    const { style, ...attrs } = wornBy({ palette, form, accent });
    const has = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined)) as Record<string, string>;
    const own = Object.fromEntries(Object.entries(style as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
    const values = { ...wearing(palettes, has), ...own, ...wearing(devices, has, ".lm-devices") };
    return (token: string): Seen => colourOf(`var(${token})`, values).rgb;
  };
  // what is drawn with them: the sky's milky way, its dust with the vault and the horizon; the devices' lines, metal and light
  const SKY = ["--lm-quiet", "--lm-quiet-line"];
  const DEVICES = ["--dl-l", "--dl-m2", "--dl-m3", "--dl-s2", "--dl-s3", "--dl-s4"];
  const FORMS = Object.keys(TONES) as AthenaForm[];

  it.each(PALETTES)("are in the person's hue in %s, and without one in hers", (p) => {
    for (const token of [...SKY, ...DEVICES]) {
      expect(apart(seen(p, "flock", 12)(token), seen(p, "flock", 228)(token)), `${token}: two colours`).toBeGreaterThan(0.02);
      expect(apart(seen(p, "flock", "own")(token), seen(p, "ink", "own")(token)), `${token}: two of her`).toBeGreaterThan(0.02);
      // the colour somebody chose stays, whoever she is
      expect(seen(p, "flock", 130)(token), token).toEqual(seen(p, "ink", 130)(token));
    }
  });

  it.each(PALETTES)("stay as light as the palette has them in %s, at every hue", (p) => {
    const words = ["--lm-mt-ink", "--lm-mt-hot"].map((k) => hex(worn(p, "")[k]!));
    const ground = hex(worn(p, "")["--lm-mt-bg"]!);
    for (const hue of HUES) {
      const night = seen(p, "flock", hue)("--lm-quiet");
      // the band of the milky way and two of its bright places lie over each other with less than half of its light
      for (const ink of words) expect(contrast(ink, on(ground, night, 0.45) as RGB), `${hue}`).toBeGreaterThanOrEqual(7);
    }
  });

  it.each(PALETTES)("are never taken for what waits for the person in %s", (p) => {
    const looks: [AthenaForm, Accent][] = [...FORMS.map((f): [AthenaForm, Accent] => [f, "own"]), ...HUES.map((h): [AthenaForm, Accent] => ["flock", h])];
    for (const [form, accent] of looks) {
      const of = seen(p, form, accent);
      const you = of("--lm-mt-you");
      for (const token of ["--lm-quiet-line", "--dl-bird"]) expect(apart(of(token), you), `${token}: ${form}, ${accent}`).toBeGreaterThan(0.07);
    }
  });

  it("are what the sky is drawn with", () => {
    const rules = (part: string) => [...projects.matchAll(new RegExp(`\\.${part}(?:::before)? \\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("");
    expect(rules("lm-sky__light")).toMatch(/color: var\(--lm-quiet\)/);
    expect(rules("lm-sky__horizon")).toMatch(/--lm-quiet-line/);
    expect(rules("lm-sky__horizon")).not.toMatch(/--lm-mt-cool/);
  });
});
