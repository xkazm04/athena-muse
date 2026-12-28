// @vitest-environment node
// The code rules for every stylesheet under src/lumen/ (ADRs 0086, 0087, 0088):
// - a reduced-motion block in each sheet;
// - type sized only through tokens, and every Lumen type token resolving to 12 px or more on the app's scale;
// - literal colours only in theme/palettes.css, and only as named custom properties;
// - z-index only through a variable;
// - every selector scoped under [data-lumen], every keyframe named lm-*;
// - a class is given its looks by one part of the app only: every sheet is on the page at once, so the same name in
//   two parts lays the one over the other;
// - logical properties only, so the frame mirrors whole under a right-to-left locale.
// The canvas of a design (lab/mind) is a world with a scale of its own: its letters are px of that world, set inline by a
// look, and `left` places things in it, since it grows to the right in every language. There the smallest size on the
// screen is the rule: nothing is written that is smaller than READABLE at the zoom it is seen at.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { READABLE } from "../lab/mind/MindMap";
import { SMALL } from "../lab/mind/size";

const lumen = fileURLToPath(new URL("..", import.meta.url));
const appTokens = fileURLToPath(new URL("../../theme/tokens.css", import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return name.endsWith(".css") ? [p] : [];
  });
}

const files = walk(lumen).map((p) => ({ name: relative(lumen, p).split(sep).join("/"), css: readFileSync(p, "utf8") }));
const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const PALETTES = "theme/palettes.css";

/** Classes one part draws and another names on purpose. */
const SHARED: Readonly<Record<string, string>> = {
  "lm-stage": "motion/motion.css says how the stage moves from page to page, not what it looks like",
};

/** Every rule's selector list (at-rule preludes and keyframe steps excluded). */
function selectors(css: string): string[] {
  const out: string[] = [];
  for (const m of uncommented(css).matchAll(/([^{};]+)\{/g)) {
    const sel = m[1]!.trim();
    if (!sel || sel.startsWith("@")) continue;
    if (/^(from|to|\d+%)(\s*,\s*(from|to|\d+%))*$/.test(sel)) continue;
    out.push(...splitTop(sel, ",").map((s) => s.trim()));
  }
  return out;
}

/** Declarations as [property, value], custom properties included. */
function declarations(css: string): [string, string][] {
  return [...uncommented(css).matchAll(/([-\w]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1]!, m[2]!.trim()]);
}

/** Splits at `by` outside parentheses and quotes. */
function splitTop(s: string, by: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (!quote && depth === 0 && (by === " " ? /\s/.test(ch) : ch === by)) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The app's type scale at its default size (ui/look.css only ever raises it). */
const scale = Object.fromEntries(
  [...readFileSync(appTokens, "utf8").matchAll(/--(fs-[\w-]+):\s*(\d+(?:\.\d+)?)px;/g)].map((m) => [m[1]!, Number(m[2])]),
);

/** Lumen's type tokens (theme/tokens.css, and a page's character in theme/character.css), resolved in px
 * on that scale; a token may name another Lumen type token. */
function lumenType(): Record<string, number> {
  const css = ["theme/tokens.css", "theme/character.css"].map((n) => files.find((f) => f.name === n)!.css).join("\n");
  const out: Record<string, number> = {};
  for (const [prop, given] of declarations(css)) {
    if (!prop.startsWith("--lm-fs-")) continue;
    const named = /^var\((--lm-fs-[\w-]+)\)$/.exec(given);
    const value = named ? declarations(css).find(([p]) => p === named[1])?.[1] ?? given : given;
    const m = /^(?:calc\()?var\(--(fs-[\w-]+)\)(?:\s*([+-])\s*(\d+(?:\.\d+)?)px\))?$/.exec(value);
    expect(m, `${prop}: ${value} is built from the app's scale`).toBeTruthy();
    const base = scale[m![1]!];
    expect(base, `${prop}: --${m![1]} is on the app's scale`).toBeTypeOf("number");
    const px = base! + (m![2] === "-" ? -1 : 1) * Number(m![3] ?? 0);
    // a token set again under a media query is held to the floor at each of its values
    out[prop.slice(2)] = Math.min(out[prop.slice(2)] ?? Infinity, px);
  }
  return out;
}

const PHYSICAL = [
  /^(left|right|top|bottom)$/,
  /^(margin|padding|scroll-margin|scroll-padding)-(left|right|top|bottom)$/,
  /^border-(left|right|top|bottom)(-(width|style|color))?$/,
  /^border-(top|bottom)-(left|right)-radius$/,
  /^(min-|max-)?(width|height)$/,
  /^overscroll-behavior-[xy]$/,
];

/** Four-sided shorthands whose sides do not mirror: `margin: 0 8px 0 16px` stays put under Arabic. */
function unmirrored(prop: string, value: string): boolean {
  const sides = ["margin", "padding", "inset", "border-width", "border-style", "border-color", "scroll-margin", "scroll-padding"];
  if (sides.includes(prop)) {
    const v = splitTop(value, " ").filter((x) => x !== "!important");
    return v.length === 4 && v[1] !== v[3];
  }
  if (prop === "border-radius") {
    const v = splitTop(value.split("/")[0]!, " ");
    return v.length > 1 && new Set(v).size > 1;
  }
  return false;
}

describe("Lumen's stylesheets", () => {
  it("finds the theme's and the shell's sheets", () => {
    const names = files.map((f) => f.name);
    for (const n of ["theme/tokens.css", "theme/palettes.css", "theme/fonts.css", "shell/frame.css", "shell/stage.css", "shell/dock.css", "shell/sheet.css"])
      expect(names).toContain(n);
  });

  it.each(files.map((f) => [f.name, f.css] as const))("%s stills its motion under reduced motion", (_name, css) => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("builds every type token from the app's scale, none under 12 px", () => {
    const type = lumenType();
    expect(Object.keys(type).length).toBeGreaterThan(5);
    for (const [name, px] of Object.entries(type)) expect(px, name).toBeGreaterThanOrEqual(12);
  });

  it("hold the canvas's own scale to 13 px on the screen", () => expect(SMALL * READABLE).toBeGreaterThanOrEqual(13));

  it("give a class its looks in one part of the app only", () => {
    const by = new Map<string, Set<string>>();
    for (const { name, css } of files)
      for (const sel of selectors(css)) {
        const alone = /^\[data-lumen\] \.(lm-[\w-]+)$/.exec(sel)?.[1];
        if (alone && !(alone in SHARED)) by.set(alone, (by.get(alone) ?? new Set()).add(name.slice(0, name.lastIndexOf("/"))));
      }
    expect(by.size).toBeGreaterThan(500);
    expect([...by].filter(([, parts]) => parts.size > 1).map(([cls, parts]) => `${cls}: ${[...parts].join(", ")}`)).toEqual([]);
  });

  it.each(files.map((f) => [f.name, f.css] as const))("%s sizes type only through tokens", (_name, css) => {
    for (const [prop, value] of declarations(css)) {
      if (prop === "font-size") expect(value, `${prop}: ${value}`).toMatch(/^(var\(--(lm-)?fs-[\w-]+\)|inherit)$/);
      if (prop === "font" && value !== "inherit") expect(value, `${prop}: ${value}`).toMatch(/var\(--(lm-)?fs-[\w-]+\)/);
      if (prop === "font-size" || prop === "font") {
        const px = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
        expect(px.filter((n) => n < 12), `${prop}: ${value}`).toEqual([]);
      }
    }
  });

  it.each(files.map((f) => [f.name, f.css] as const))("%s names its colours and layers", (name, css) => {
    const literal = /#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(|\b(white|black)\b/i;
    for (const [prop, value] of declarations(css)) {
      if (prop.startsWith("--") && name === PALETTES) continue; // the palettes name every colour, as tokens
      expect(value, `${name}: ${prop}: ${value}`).not.toMatch(literal);
      if (prop === "z-index") expect(value, `${name}: z-index`).toMatch(/^var\(--lm-z-[\w-]+\)$/);
    }
  });

  it.each(files.map((f) => [f.name, f.css] as const))("%s scopes every selector under [data-lumen]", (name, css) => {
    for (const sel of selectors(css)) expect(sel.startsWith("[data-lumen]"), `${name}: ${sel}`).toBe(true);
    for (const m of uncommented(css).matchAll(/@keyframes\s+([-\w]+)/g)) expect(m[1], name).toMatch(/^lm-/);
  });

  it.each(files.map((f) => [f.name, f.css] as const))("%s uses logical properties only", (name, css) => {
    for (const [prop, value] of declarations(css)) {
      if (prop.startsWith("--")) continue;
      expect(PHYSICAL.some((re) => re.test(prop)), `${name}: ${prop}: ${value}`).toBe(false);
      expect(unmirrored(prop, value), `${name}: ${prop}: ${value}`).toBe(false);
      if (/^(text-align|float|clear|caption-side)$/.test(prop)) expect(value, `${name}: ${prop}`).not.toMatch(/\b(left|right)\b/);
    }
  });

  it("knows a physical rule when it sees one", () => {
    const bad = "[data-lumen] .x { margin-left: 4px; padding: 0 8px 0 16px; text-align: left; border-radius: 4px 0 0 4px; width: 2px; }";
    const found = declarations(bad).filter(
      ([p, v]) => PHYSICAL.some((re) => re.test(p)) || unmirrored(p, v) || (p === "text-align" && /left|right/.test(v)),
    );
    expect(found.map(([p]) => p)).toEqual(["margin-left", "padding", "text-align", "border-radius", "width"]);
  });
});
