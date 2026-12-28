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

// ---------- a page's character (theme/character.css, ADR NEXT-a in docs/features/lumen.md) ----------
// Every warmth on every material in every palette keeps body ink on a panel at 4.5:1 or more, and the
// accent (the tint, at every hue) at 3:1 or more. A panel is translucent, so each stop of its fill is laid
// over each of the palette's backgrounds, and its texture (paper's grain, velvet's sheen, a blueprint's
// lines) over that at its strongest; a fill or a texture in the page's hue is read at every hue.

const sheet = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const CHAR = sheet("../theme/character.css");
const TOKENS = sheet("../theme/tokens.css");
const RAW = readFileSync(fileURLToPath(new URL("../theme/palettes.css", import.meta.url)), "utf8");

/** The declarations of the rules in `source` whose selector is exactly `selector`. */
function ruleIn(source: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.trim() !== selector) continue;
    for (const d of m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  }
  return out;
}

/** A grain's colour at its strongest, from the noise's colour matrix in a palette rule's data URI. */
function grains(selector: string): Record<string, RGBA> {
  const out: Record<string, RGBA> = {};
  for (const m of RAW.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim() !== selector) continue;
    const g = /(--[\w-]+-grain):\s*url\("[^"]*values='0 0 0 0 ([\d.]+)\s+0 0 0 0 ([\d.]+)\s+0 0 0 0 ([\d.]+)\s+0 0 0 ([\d.]+) 0'/.exec(m[2]!);
    if (g) out[g[1]!] = [Number(g[2]), Number(g[3]), Number(g[4]), Number(g[5])];
  }
  return out;
}

type RGBA = [number, number, number, number];
const splitArgs = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

/** The colours a value paints with (each stop of a gradient), at a hue, var() read in `tokens`. */
function paints(value: string, hue: number, tokens: Record<string, string>, grain: Record<string, RGBA> = {}): RGBA[] {
  const v = value.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) {
    if (grain[ref[1]!]) return [grain[ref[1]!]!];
    const next = tokens[ref[1]!];
    expect(next, `${ref[1]} is named`).toBeDefined();
    return paints(next!, hue, tokens, grain);
  }
  if (v === "transparent" || v === "none") return [];
  const hexed = /^#([0-9a-f]{6})$/i.exec(v);
  if (hexed) return [[...hex(v), 1]];
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(v);
  if (rgba) return [[Number(rgba[1]) / 255, Number(rgba[2]) / 255, Number(rgba[3]) / 255, Number(rgba[4])]];
  const hsla = /^hsl\(var\(--lm-hue, \d+\) (\d+)% (\d+)%(?: \/ ([\d.]+))?\)$/.exec(v);
  if (hsla) return [[...hsl(hue, Number(hsla[1]), Number(hsla[2])), Number(hsla[3] ?? 1)]];
  const gradient = /^(?:repeating-)?(?:linear|radial)-gradient\((.*)\)$/.exec(v);
  if (gradient) {
    return splitArgs(gradient[1]!).flatMap((stop) => {
      const colourOf = /^(var\([^)]*\)|#[0-9a-f]{6}|rgba\([^)]*\)|hsl\((?:[^()]|\([^()]*\))*\)|transparent)/i.exec(stop);
      return colourOf ? paints(colourOf[1]!, hue, tokens, grain) : []; // an angle, a size or a place
    });
  }
  const list = splitArgs(v);
  if (list.length > 1) return list.flatMap((layer) => paints(layer, hue, tokens, grain));
  throw new Error(`a colour the gate cannot read: ${v}`);
}

const over = (top: RGBA, under: RGB): RGB => [0, 1, 2].map((i) => top[3] * top[i]! + (1 - top[3]) * under[i]!) as RGB;

const CORE = ruleIn(TOKENS, "[data-lumen]");
const WARMTHS = ["warm", "neutral", "cool"] as const;
const MATERIALS = ["glass", "paper", "velvet", "grid"] as const;
const SELECTOR = { lumen: "[data-lumen]", pearl: '[data-lumen][data-palette="pearl"]', dune: '[data-lumen][data-palette="dune"]' } as const;
const HUE_STEP = 5;

describe("a page's character", () => {
  it.each(Object.entries(PALETTES))("keeps body ink at 4.5:1 and the accent at 3:1 on every panel in %s, at every hue", (name, p) => {
    const tokens = { ...CORE, ...p.own };
    const grain = { ...grains("[data-lumen]"), ...(name === "lumen" ? {} : grains(SELECTOR[name as keyof typeof SELECTOR])) };
    const grounds = ["--lm-bg", "--lm-bg2"].map((k) => hex(p.own[k]!));
    const accents = ["--lm-tint", "--lm-tint-2"].map((k) => tint(p.tint[k]));
    const lows: string[] = [];
    for (const material of MATERIALS) {
      const look = material === "glass" ? {} : ruleIn(CHAR, `[data-lumen][data-material="${material}"]`);
      const fill = look["--lm-panel-fill"] ?? CORE["--lm-panel-fill"]!;
      const texture = look["--lm-panel-texture"] ?? CORE["--lm-panel-texture"]!;
      for (const warmth of WARMTHS) {
        const lean = warmth === "neutral" ? {} : ruleIn(CHAR, `[data-lumen][data-warmth="${warmth}"]`);
        const inks = ["--lm-ink", "--lm-ink2"].map((k) => hex((lean[k] ? tokens[/^var\((--[\w-]+)\)$/.exec(lean[k]!)![1]!] : tokens[k])!));
        let ink = Infinity;
        let accent = Infinity;
        for (let hue = 0; hue < 360; hue += HUE_STEP) {
          const panels = grounds.flatMap((g) => paints(fill, hue, tokens, grain).map((stop) => over(stop, g)));
          const marked = panels.flatMap((panel) => [panel, ...paints(texture, hue, tokens, grain).map((mark) => over(mark, panel))]);
          for (const panel of marked) {
            for (const i of inks) ink = Math.min(ink, contrast(i, panel));
            for (const a of accents) accent = Math.min(accent, contrast(a(hue), panel));
          }
        }
        if (ink < 4.5 || accent < 3) lows.push(`${warmth} ${material}: ink ${ink.toFixed(2)}, accent ${accent.toFixed(2)}`);
      }
    }
    expect(lows).toEqual([]);
  });

  it("names a fill, an edge and a texture for every material off glass, and an ink and a lean for every warmth off neutral, in each palette", () => {
    for (const [name, sel] of Object.entries(SELECTOR)) {
      const own = name === "lumen" ? rule(sel) : { ...BASE, ...rule(sel) };
      for (const m of ["paper", "velvet", "grid"]) for (const k of ["fill", "edge"]) expect(own[`--lm-${m}-${k}`], `${name} --lm-${m}-${k}`).toBeDefined();
      for (const w of ["warm", "cool"]) for (const k of ["ink", "ink2", "lean"]) expect(own[`--lm-${w}-${k}`], `${name} --lm-${w}-${k}`).toBeDefined();
    }
  });

  it("can tell a low contrast when it sees one", () => {
    const tokens = { "--lm-dim": "rgba(255, 255, 255, 0.9)" };
    const [panel] = paints("linear-gradient(180deg, var(--lm-dim), transparent 70%)", 0, tokens).map((s) => over(s, [0, 0, 0]));
    expect(contrast(hex("#eef1f8"), panel!)).toBeLessThan(1.5);
  });
});

// ---------- a page's light (the aurora behind the panels, ADR NEXT-n) ----------
// On a project's page the aurora's three lights come from its accents, leaned by its warmth, and in Pearl
// from three soft glows of the page's own hue (the owner: "subtle pink gradients" for a wedding). The
// aurora is one blurred, translucent layer, so each light reaches the page at the aurora's opacity times
// its own; every warmth on every material keeps body ink at 4.5:1 and the accent at 3:1 over each light
// at its strongest, at every fifth hue, in every palette.

type Lab = [number, number, number];
const toLab = (c: RGB): Lab => {
  const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = c.map(lin) as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const fromLab = ([L, A, B]: Lab): RGB => {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const enc = (x: number) => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(enc) as RGB;
};

/** One colour a token names, at a hue: var(), a hex, rgba(), a hue's hsl() (with its offset), color-mix(). */
function colour(value: string, hue: number, tokens: Record<string, string>): RGBA {
  const v = value.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) {
    expect(tokens[ref[1]!], `${ref[1]} is named`).toBeDefined();
    return colour(tokens[ref[1]!]!, hue, tokens);
  }
  if (v === "transparent") return [0, 0, 0, 0];
  if (/^#[0-9a-f]{6}$/i.test(v)) return [...hex(v), 1];
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(v);
  if (rgba) return [Number(rgba[1]) / 255, Number(rgba[2]) / 255, Number(rgba[3]) / 255, Number(rgba[4])];
  if (v.startsWith("hsl(")) return [...tint(v)(hue), 1];
  const mix = /^color-mix\(in oklab, (.*)\)$/.exec(v);
  if (mix) {
    const [first, second] = splitArgs(mix[1]!);
    const share = /^(.*) (\d+(?:\.\d+)?)%$/.exec(first!);
    expect(share, `a share in ${v}`).toBeTruthy();
    const p = Number(share![2]) / 100;
    const a = colour(share![1]!, hue, tokens);
    const b = colour(second!, hue, tokens);
    const alpha = p * a[3] + (1 - p) * b[3];
    if (b[3] === 0) return [a[0], a[1], a[2], alpha]; // into transparent: the colour, fainter
    const [la, lb] = [toLab([a[0], a[1], a[2]]), toLab([b[0], b[1], b[2]])];
    return [...fromLab([0, 1, 2].map((i) => p * la[i]! + (1 - p) * lb[i]!) as Lab), alpha];
  }
  throw new Error(`a colour the gate cannot read: ${v}`);
}

const LIGHTS = ["--lm-aurora-1", "--lm-aurora-2", "--lm-aurora-3"] as const;

/** The tokens of a project's page in a palette with a warmth: the core, the palette, its tint, the warmth. */
function pageTokens(name: keyof typeof PALETTES, warmth: (typeof WARMTHS)[number]): Record<string, string> {
  const p = PALETTES[name];
  const lean = warmth === "neutral" ? {} : ruleIn(CHAR, `[data-lumen][data-warmth="${warmth}"]`);
  // the palette's own tinted rule is the more specific: it holds over a warmth's
  return { ...CORE, ...p.own, ...rule("[data-lumen][data-tint]"), ...lean, ...p.tint };
}

describe("a page's light", () => {
  it.each(Object.entries(PALETTES))("keeps body and muted ink at 4.5:1 and the accent at 3:1 over every light of the aurora in %s", (name, p) => {
    const lows: string[] = [];
    const grain = { ...grains("[data-lumen]"), ...(name === "lumen" ? {} : grains(SELECTOR[name as keyof typeof SELECTOR])) };
    for (const warmth of WARMTHS) {
      const tokens = pageTokens(name as keyof typeof PALETTES, warmth);
      const opacity = Number(tokens["--lm-aurora-opacity"]);
      expect(opacity, `${name} names its aurora's opacity`).toBeGreaterThan(0);
      const inks = ["--lm-ink", "--lm-ink2"].map((k) => colour(tokens[k]!, 0, tokens));
      // muted words (a part's count, its source, a question's help line, the page's kicker) are read too:
      // 4.5:1 on a panel and on the page's own ground (UI night: 3.6:1 on Celebration's rose, 3.8:1 on
      // Ledger's part)
      const muted = colour(tokens["--lm-ink3"]!, 0, tokens);
      for (const material of MATERIALS) {
        const look = material === "glass" ? {} : ruleIn(CHAR, `[data-lumen][data-material="${material}"]`);
        const fill = look["--lm-panel-fill"] ?? CORE["--lm-panel-fill"]!;
        const texture = look["--lm-panel-texture"] ?? CORE["--lm-panel-texture"]!;
        let ink = Infinity;
        let accent = Infinity;
        let quiet = Infinity;
        for (let hue = 0; hue < 360; hue += HUE_STEP) {
          const grounds = ["--lm-bg", "--lm-bg2"].flatMap((k) => {
            const bg = hex(p.own[k]!);
            return LIGHTS.map((light) => {
              const [r, g, b, a] = colour(tokens[light]!, hue, tokens);
              return over([r, g, b, a * opacity], bg);
            });
          });
          const panels = grounds.flatMap((g) => paints(fill, hue, tokens, grain).map((stop) => over(stop, g)));
          const marked = panels.flatMap((panel) => [panel, ...paints(texture, hue, tokens, grain).map((mark) => over(mark, panel))]);
          const tints = ["--lm-tint", "--lm-tint-2"].map((k) => tint(p.tint[k])(hue));
          for (const panel of marked) {
            for (const i of inks) ink = Math.min(ink, contrast([i[0], i[1], i[2]], panel));
            for (const a of tints) accent = Math.min(accent, contrast(a, panel));
            quiet = Math.min(quiet, contrast([muted[0], muted[1], muted[2]], panel));
          }
          for (const g of grounds) quiet = Math.min(quiet, contrast([muted[0], muted[1], muted[2]], g));
        }
        if (ink < 4.5 || accent < 3 || quiet < 4.5) lows.push(`${warmth} ${material}: ink ${ink.toFixed(2)}, accent ${accent.toFixed(2)}, muted ${quiet.toFixed(2)}`);
      }
    }
    expect(lows).toEqual([]);
  });

  it.each(Object.entries(PALETTES))("reads as well on the ground the glass takes where it is not blurred (tiers.css) in %s", (name, p) => {
    for (const warmth of WARMTHS) {
      const tokens = pageTokens(name as keyof typeof PALETTES, warmth);
      const [r0, g0, b0, a0] = colour(tokens["--lm-ground"]!, 0, tokens);
      let worst = Infinity;
      for (let hue = 0; hue < 360; hue += HUE_STEP)
        for (const light of LIGHTS) {
          const [r, g, b, a] = colour(tokens[light]!, hue, tokens);
          const page = over([r, g, b, a * Number(tokens["--lm-aurora-opacity"])], hex(p.own["--lm-bg"]!));
          const ground = over([r0, g0, b0, a0], page);
          for (const stop of paints(tokens["--lm-glass"]!, hue, tokens))
            for (const ink of ["--lm-ink", "--lm-ink2", "--lm-ink3"]) {
              const [ir, ig, ib] = colour(tokens[ink]!, 0, tokens);
              worst = Math.min(worst, contrast([ir, ig, ib], over(stop, ground)));
            }
        }
      expect(worst, `${name} ${warmth}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("lights Pearl's page with soft glows of its own hue, whatever the warmth", () => {
    const pearl = PALETTES.pearl.tint;
    for (const light of LIGHTS) {
      for (const warmth of WARMTHS) {
        const tokens = pageTokens("pearl", warmth);
        for (const hue of [345, 30, 210]) {
          const [r, g, b, a] = colour(tokens[light]!, hue, tokens);
          const glow = toLab([r, g, b]);
          expect(glow[0], `${light} ${warmth} at ${hue} is light`).toBeGreaterThan(0.8);
          expect(a, `${light} ${warmth} at ${hue} is soft`).toBeLessThanOrEqual(0.9);
        }
      }
      expect(pearl[light], `${light} is Pearl's on a project's page`).toBeDefined();
    }
    // a rose page's first light is rose: red above green and blue
    const [r, g, b] = colour(pageTokens("pearl", "warm")["--lm-aurora-1"]!, 345, pageTokens("pearl", "warm"));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("can read a colour mixed into another, and into transparent", () => {
    const tokens = { "--x": "#ff0000", "--y": "#0000ff" };
    expect(colour("color-mix(in oklab, var(--x) 40%, transparent)", 0, tokens)).toEqual([1, 0, 0, 0.4]);
    const half = colour("color-mix(in oklab, var(--x) 50%, var(--y))", 0, tokens);
    expect(half[3]).toBe(1);
    expect(half[0]).toBeGreaterThan(0.4);
    expect(half[2]).toBeGreaterThan(0.4);
  });
});
