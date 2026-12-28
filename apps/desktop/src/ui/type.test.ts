// @vitest-environment node
// The text sizes reach everything (ADR NEXT-ts): every type token grows at each larger step, and no words are
// sized by a number of their own.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));
const daemon = fileURLToPath(new URL("../../../../src/athena", import.meta.url));

function walk(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" || name === "testing" ? [] : walk(p, ext);
    return ext.test(name) && !/\.test\./.test(name) ? [p] : [];
  });
}

const read = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const named = (root: string, p: string) => relative(root, p).split(sep).join("/");
const sheets = walk(src, /\.css$/).map((p) => ({ name: named(src, p), css: read(p) }));
const declared = (css: string) => [...css.matchAll(/(--(?:lm-)?fs-[\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => ({ token: m[1]!, value: m[2]!.trim() }));

const block = (css: string, step: string) =>
  new Set(declared(new RegExp(`:root\\[data-type-scale="${step}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "").map((d) => d.token));

/** Home belongs to its own session: its clamps still hold their middle term to the window alone. */
const NOT_YET = "lumen/home/home.css";

/** Why a type token would stand still at a larger step; null when the step reaches it. */
function unreached(token: string, value: string, raised: ReadonlySet<string>): string | null {
  if (raised.has(token)) return null;
  // inline code goes by the words around it
  if (/^[\d.]+em$/.test(value)) return null;
  if (!/var\(--(?:lm-)?fs-/.test(value)) return "a number of its own";
  // a middle term led by the window's size has to add the step, or the letters only grow at the two ends
  const middles = [...value.matchAll(/clamp\((.*)\)$/g)].flatMap((m) => m[1]!.split(/,\s*(?![^()]*\))/).slice(1, 2));
  if (middles.some((m) => /\d(vh|vw)\b/.test(m) && !m.includes("var(--fs-grow)"))) return "its window-led term leaves the step out";
  return null;
}

/** A length written into a size: what stands in `var()` is a token, a line height is not a size. */
function raw(value: string): boolean {
  let v = value;
  while (/var\([^()]*\)/.test(v)) v = v.replace(/var\([^()]*\)/g, "T");
  v = v.replace(/\/\s*(calc\([^()]*\)|[\d.]+(px|em|rem)?)/g, "");
  return /(^|[^\w.-])\d*\.?\d+(px|em|rem|pt|vh|vw|%)/.test(v);
}

/** Code that paints letters itself, at sizes it works out: what each one is. */
const PAINTED: Readonly<Record<string, string>> = {
  "lumen/home/emblems.ts": "one glyph cut into a texture",
  "lumen/lab/text.ts": "measured at 100 px and used as a ratio",
  "lumen/meeting/stage/relief-word.ts": "measured at 100 px, then fitted to the stage",
};
/** Documents the daemon serves whose sizes are their own, and why. */
const OWN: readonly [string, string][] = [
  ["pages/frame/", "her pages are made larger as a whole (lumen/pages/frame/door.ts)"],
  ["pages/looks/", "worn by her pages inside that frame, so made larger with them"],
  ["pages/example/", "an example of her pages"],
  ["browser/fixture.py", "a page for the browser's tests"],
];

describe("the text sizes", () => {
  const look = sheets.find((s) => s.name === "ui/look.css")!.css;

  it.each(["large", "largest"])("every type token is reached at %s", (step) => {
    const raised = block(look, step);
    const still = sheets
      .filter((s) => s.name !== NOT_YET)
      .flatMap((s) => declared(s.css).map((d) => ({ ...d, why: unreached(d.token, d.value, raised), at: s.name })))
      .filter((d) => d.why)
      .map((d) => `${d.at}: ${d.token}: ${d.value} (${d.why})`);
    expect(still).toEqual([]);
  });

  it("knows a token that stands still when it sees one", () => {
    const raised = new Set(["--fs-md"]);
    expect(unreached("--fs-new", "20px", raised)).toBeTruthy();
    expect(unreached("--fs-new", "clamp(var(--fs-md), 2vh, var(--fs-lg))", raised)).toBeTruthy();
    expect(unreached("--fs-new", "clamp(var(--fs-md), calc(2vh + var(--fs-grow)), var(--fs-lg))", raised)).toBeNull();
    expect(unreached("--fs-new", "calc(var(--fs-md) + 1px)", raised)).toBeNull();
    for (const v of ["13px", "0.92em", "600 12px/1.2 sans-serif", "max(16px, var(--fs-md))"]) expect(raw(v), v).toBe(true);
    for (const v of ["var(--fs-md)", "500 var(--fs-md) / 18px var(--font-sans)", "inherit"]) expect(raw(v), v).toBe(false);
  });

  it("no sheet of the app sizes words by a number", () => {
    const found = sheets.flatMap((s) =>
      [...s.css.matchAll(/(?<![-\w])(font-size|font)\s*:\s*([^;{}]+);/g)].filter((m) => raw(m[2]!)).map((m) => `${s.name}: ${m[1]}: ${m[2]}`),
    );
    expect(found).toEqual([]);
  });

  it("no code of the app sizes words by a number", () => {
    const found = walk(src, /\.tsx?$/)
      .map((p) => ({ name: named(src, p), code: read(p) }))
      .filter(({ name }) => !(name in PAINTED))
      .flatMap(({ name, code }) =>
        [...code.matchAll(/(fontSize\s*[:=]\s*["'{]*\d|font-size\s*[:=]\s*["']?\d|\.font\s*=\s*[`"'][^`"'\n]*?\d+px|font\s*:\s*["'`][^"'`\n]*?\d+px)/g)].map((m) => `${name}: ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  it("no document the daemon serves to the app sizes words by a number", () => {
    const found = walk(daemon, /\.(css|html|js)$/)
      .map((p) => ({ name: named(daemon, p), code: read(p) }))
      .filter(({ name }) => !OWN.some(([at]) => name.startsWith(at)))
      .flatMap(({ name, code }) =>
        [...code.matchAll(/(?<![-\w])(font-size|font)\s*:\s*([^;{}"`]+)/g)]
          // 16 px at least: a smaller field makes a phone zoom the page when it is focused
          .filter((m) => m[2]!.trim() !== "max(16px, var(--fs-md))" && raw(m[2]!))
          .map((m) => `${name}: ${m[1]}: ${m[2]}`),
      );
    expect(found).toEqual([]);
  });
});
