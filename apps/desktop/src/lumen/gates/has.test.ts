// @vitest-environment node
// A rule that looks inside an element (`:has()`) names what it is about at its end. The browser keeps, for every such rule,
// what to look at again when anything under a looked-into element changes; one that ends in "anything but this"
// (`.a:has(.b) > :not(.c)`) makes that the whole page, for every change anywhere and by every other `:has()`
// too. Two of them made a project's page restyle all its 800 elements 32 times to open (28 December 2026).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../..", import.meta.url));

/** `text` cut at each `at` that stands outside brackets. */
function cut(text: string, at: RegExp): string[] {
  const out = [""];
  let depth = 0;
  for (const c of text) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (!depth && at.test(c)) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** What a selector's last part says it is about, without what it says it is not and what it holds. */
function named(selector: string): boolean {
  let last = cut(selector, /[\s>+~]/).at(-1)!;
  for (let was = ""; was !== last; ) {
    was = last;
    last = last.replace(/:(?:not|has|where|nth-[\w-]+)\((?:[^()]|\([^()]*\))*\)/g, "");
  }
  return /[.#[]|^[a-z]/i.test(last);
}

export function wide(css: string): string[] {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{/g);
  return [...rules].flatMap((m) => cut(m[1]!, /,/)).filter((s) => s.includes(":has(") && !s.startsWith("@") && !named(s));
}

it("knows a rule that ends in nothing the browser can look up", () => {
  expect(wide(".a:has(> .b) > :not(.c) { x: y }")).toHaveLength(1);
  expect(wide(".a:has(> .b) > * { x: y }")).toHaveLength(1);
  expect(wide(".a:has(> .b, > .d) > .c, .a:not(:has(.b)), .a:has(b) > p { x: y }")).toEqual([]);
});

it("finds none in the window's sheets", () => {
  const sheets = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
  expect(sheets.length).toBeGreaterThan(20);
  expect(sheets.flatMap((f) => wide(readFileSync(join(SRC, f), "utf8")).map((s) => `${f}: ${s}`))).toEqual([]);
});
