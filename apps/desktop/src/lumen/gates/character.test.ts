// A page's character (ADR NEXT-a, docs/features/lumen.md "One look, worn per situation"): with no
// character the look is exactly today's, each axis value sets tokens only and stays in its bounds, and a
// preset is a set of axis values, never a look of its own.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHARACTER_PRESETS } from "../../lib/contract";
import { AXES, AXIS_VALUES } from "../theme/character";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = read("../theme/tokens.css");
const CHARACTER = read("../theme/character.css");
const SHEETS = {
  stage: read("../shell/stage.css"),
  frame: read("../shell/frame.css"),
  lines: read("../use/lines.css"),
} as const;

/** The declarations of the rules whose selector is exactly `selector` (outside media queries' own rules too). */
function rule(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.trim().replace(/\s+/g, " ") !== selector) continue;
    for (const d of m[2]!.matchAll(/([-\w]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim().replace(/\s+/g, " ");
  }
  return out;
}

/** Every rule of a sheet: its selector and its declarations. */
const rules = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim().replace(/\s+/g, " "),
    decls: [...m[2]!.matchAll(/([-\w]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()] as const),
  }));

const CORE = rule(TOKENS, "[data-lumen]");
/** The colours every palette names (palettes.css): a warmth moves the ink to one of these. */
const NAMED = rule(read("../theme/palettes.css"), "[data-lumen]");

/** The tokens a page's character moves, each with today's value: the default is exactly this. */
const TODAY: Record<string, string> = {
  "--lm-pad-x": "18px",
  "--lm-pad-head": "14px",
  "--lm-pad-y": "10px",
  "--lm-pad-foot": "14px",
  "--lm-row": "0.4em",
  "--lm-leading": "1.45",
  "--lm-panel-r": "var(--lm-r)",
  "--lm-piece-r": "var(--lm-r-sm)",
  "--lm-tag-r": "6px",
  "--lm-mark-r": "50%",
  "--lm-heading": "var(--lm-sans)",
  "--lm-heading-weight": "500",
  "--lm-heading-tracking": "-0.035em",
  "--lm-pt-face": "var(--lm-mono)",
  "--lm-pt-weight": "500",
  "--lm-fs-pt": "var(--lm-fs-ui)",
  "--lm-pt-tracking": "0.12em",
  "--lm-pt-case": "uppercase",
  "--lm-panel-fill": "var(--lm-glass)",
  "--lm-panel-edge": "var(--lm-line)",
  "--lm-panel-blur": "blur(22px) saturate(1.25)",
  "--lm-panel-shadow": "var(--lm-shadow-panel)",
  "--lm-panel-texture": "none",
  "--lm-rule": "var(--lm-line)",
  "--lm-tempo": "1",
  "--lm-aurora-1": "color-mix(in oklab, var(--lm-a3) 85%, transparent)",
  "--lm-aurora-2": "color-mix(in oklab, var(--lm-a2) 32%, transparent)",
  "--lm-aurora-3": "color-mix(in oklab, var(--lm-a1) 18%, transparent)",
};

/** A value with the character's tokens read at their defaults, and plain arithmetic worked out. */
function atDefault(value: string): string {
  let v = value;
  for (let i = 0; i < 4; i++) v = v.replace(/var\((--lm-[\w-]+)\)/g, (all, name: string) => (name in TODAY ? CORE[name]! : all));
  v = v.replace(/calc\(([\d.]+)(s|em) \* 1\)/g, "$1$2");
  v = v.replace(/calc\(([\d.]+)(em) \* ([\d.]+)\)/g, (_, a: string, u: string, b: string) => `${Number((Number(a) * Number(b)).toFixed(4))}${u}`);
  v = v.replace(/calc\(([\d.]+)(em) \+ ([\d.]+)em\)/g, (_, a: string, u: string, b: string) => `${Number((Number(a) + Number(b)).toFixed(4))}${u}`);
  return v.replace(/\s+/g, " ");
}

describe("the core look, with no character", () => {
  it("names every token a character moves, at today's value", () => {
    for (const [name, value] of Object.entries(TODAY)) expect(CORE[name], name).toBe(value);
  });

  it.each([
    ["stage", "[data-lumen] .lm-panel", "border-radius", "var(--lm-r)"],
    ["stage", "[data-lumen] .lm-panel", "background", "var(--lm-glass)"],
    ["stage", "[data-lumen] .lm-panel", "border", "1px solid var(--lm-line)"],
    ["stage", "[data-lumen] .lm-panel", "backdrop-filter", "blur(22px) saturate(1.25)"],
    ["stage", "[data-lumen] .lm-panel", "box-shadow", "var(--lm-shadow-panel)"],
    ["stage", "[data-lumen] .lm-panel::after", "background", "none"],
    ["stage", "[data-lumen] .lm-ph", "padding", "14px 18px 0"],
    ["stage", "[data-lumen] .lm-pt", "font", "500 var(--lm-fs-ui) / 1.2 var(--lm-mono)"],
    ["stage", "[data-lumen] .lm-pt", "letter-spacing", "0.12em"],
    ["stage", "[data-lumen] .lm-pt", "text-transform", "uppercase"],
    ["stage", "[data-lumen] .lm-tag", "border-radius", "6px"],
    ["stage", "[data-lumen] .lm-pb", "padding", "10px 18px 14px"],
    ["frame", "[data-lumen] .lm-aurora i", "animation", "lm-drift 38s ease-in-out infinite alternate"],
    ["lines", "[data-lumen] .lm-l-table th, [data-lumen] .lm-l-table td", "padding-block", "0.35em"],
    ["lines", "[data-lumen] .lm-l-table th, [data-lumen] .lm-l-table td", "border-block-end", "1px solid var(--lm-line)"],
    ["lines", "[data-lumen] .lm-l-checks li + li", "border-block-start", "1px solid var(--lm-line)"],
    ["lines", "[data-lumen] .lm-l-checks label", "padding-block", "0.4em"],
  ] as const)("%s: %s keeps %s at %s", (sheet, selector, prop, today) => {
    const now = rule(SHEETS[sheet], selector)[prop];
    expect(now, `${selector} ${prop} is declared`).toBeDefined();
    expect(atDefault(now!)).toBe(today);
  });

  it("reads the tokens where it once wrote the values: no sheet a character moves still writes them", () => {
    // the values a character moves, written straight in a sheet instead of read from the token
    const banned = [/backdrop-filter:\s*blur\(22px\)/, /background:\s*var\(--lm-glass\)\s*;/, /lm-drift 38s/, /animation-duration:\s*\d/];
    for (const [name, css] of Object.entries(SHEETS)) for (const b of banned) expect(css, `${name} ${b}`).not.toMatch(b);
  });
});

describe("a page's character", () => {
  const all = rules(CHARACTER);

  it("sets tokens only: every rule is one axis value on the frame, and every token it sets has a core default", () => {
    const allowed = new Set(AXES.flatMap((a) => AXIS_VALUES[a].map((v) => `[data-lumen][data-${a}="${v}"]`)));
    for (const { selector, decls } of all) {
      if (selector === "[data-lumen][data-tempo]") continue; // reduced motion stills every tempo
      expect(allowed.has(selector), selector).toBe(true);
      for (const [prop] of decls) {
        expect(prop.startsWith("--lm-"), `${selector} sets ${prop}`).toBe(true);
        expect(CORE[prop] ?? NAMED[prop], `${prop} has a core default in tokens.css or palettes.css`).toBeDefined();
      }
    }
  });

  it("gives every value off the core a rule, and the core's own value none", () => {
    const core = { warmth: "neutral", voice: "sans", density: "even", shape: "even", material: "glass", tempo: "even" } as const;
    for (const axis of AXES) {
      for (const value of AXIS_VALUES[axis]) {
        const has = all.some((r) => r.selector === `[data-lumen][data-${axis}="${value}"]`);
        // sans names the core's heading again, so a voice is always one of four
        expect(has, `${axis}=${value}`).toBe(value !== core[axis] || axis === "voice");
      }
    }
  });

  it("keeps every axis within its bounds", () => {
    const px = (v: string) => Number(/^([\d.]+)px$/.exec(v)?.[1] ?? NaN);
    for (const v of ["airy", "compact"]) {
      const d = rule(CHARACTER, `[data-lumen][data-density="${v}"]`);
      for (const k of ["--lm-pad-x", "--lm-pad-head", "--lm-pad-y", "--lm-pad-foot"]) expect(px(d[k]!), `${v} ${k}`).toBeGreaterThanOrEqual(8);
      expect(px(d["--lm-pad-x"]!)).toBeLessThanOrEqual(24);
      expect(Number(d["--lm-leading"])).toBeGreaterThanOrEqual(1.3);
      expect(Number(d["--lm-leading"])).toBeLessThanOrEqual(1.7);
    }
    for (const v of ["soft", "crisp"]) {
      const s = rule(CHARACTER, `[data-lumen][data-shape="${v}"]`);
      expect(px(s["--lm-panel-r"]!)).toBeGreaterThanOrEqual(4);
      expect(px(s["--lm-panel-r"]!)).toBeLessThanOrEqual(28);
    }
    for (const v of ["calm", "brisk"]) {
      const t = Number(rule(CHARACTER, `[data-lumen][data-tempo="${v}"]`)["--lm-tempo"]);
      expect(t).toBeGreaterThanOrEqual(0.6);
      expect(t).toBeLessThanOrEqual(1.5);
    }
    // a panel's title never goes under the floor's 12 px (the sheets gate reads the sizes on the scale)
    for (const v of ["serif", "round"]) expect(rule(CHARACTER, `[data-lumen][data-voice="${v}"]`)["--lm-fs-pt"]).toMatch(/^calc\(var\(--fs-(sm|md)\) \+ [\d.]+px\)$/);
  });

  it("writes no colour: warmth and material read the colours each palette names", () => {
    expect(CHARACTER).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });

  it("makes each preset a set of axis values and a hue, and gives no preset a rule of its own", () => {
    for (const [name, def] of Object.entries(CHARACTER_PRESETS)) {
      for (const axis of AXES) expect(AXIS_VALUES[axis] as readonly string[], `${name} ${axis}`).toContain(def.axes[axis]);
      expect(Object.keys(def.axes).sort()).toEqual([...AXES].sort());
    }
    expect(CHARACTER).not.toMatch(/data-preset/);
  });
});
