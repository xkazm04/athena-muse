// @vitest-environment node
// The setup at 768 px tall and less (1280 x 720, 1366 x 768): the engine's matrix and the Ready summary fit
// the card whole by giving up spacing, never type size. "Why I ask" stands on one line and an option's
// second line steps aside, still read to a reader that hears it. The 1920 x 1080 setup is out of reach of
// this block. Measured in the browser walk (lumen-setup.md, Verified); this holds the rules in place.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./setup.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of the one `@media (max-height: 768px)` block, braces balanced. */
function block(query: string): string {
  const at = css.indexOf(`@media ${query}`);
  expect(at, query).toBeGreaterThanOrEqual(0);
  expect(css.indexOf(`@media ${query}`, at + 1), "one block").toBe(-1);
  let depth = 0;
  const start = css.indexOf("{", at);
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start + 1, i);
  }
  throw new Error("unbalanced");
}

const rules = (body: string) => [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), decl: m[2]! }));

describe("the setup at 768 px tall and less", () => {
  const short = rules(block("(max-height: 768px)"));

  it("keeps every type size: it gives up spacing only", () => {
    for (const r of short) expect(r.decl, r.sel).not.toMatch(/(^|[;\s])(font|font-size|line-height)\s*:/);
  });

  it("sets why she asks on one line, cut with an ellipsis (its whole in the tooltip)", () => {
    const why = short.find((r) => r.sel === "[data-lumen] .lm-su-whyl")!;
    expect(why.decl).toMatch(/white-space:\s*nowrap/);
    expect(why.decl).toMatch(/text-overflow:\s*ellipsis/);
  });

  it("hides an option's second line from sight only, in the matrix and the Ready rows", () => {
    const hidden = short.find((r) => r.sel.includes(".lm-su-mx .lm-su-opt .lm-su-ot small") && r.sel.includes(".lm-su-otx span"))!;
    expect(hidden.decl).toMatch(/clip-path:\s*inset\(50%\)/);
    expect(hidden.decl).not.toMatch(/display:\s*none/);
  });

  it("keeps the sticky foot flush with the card's padding, so nothing scrolls by a few pixels", () => {
    const pad = /padding-block:\s*\d+px\s+(\d+)px/.exec(short.find((r) => r.sel === "[data-lumen] .lm-su-cin")!.decl)![1];
    const foot = short.find((r) => r.sel === "[data-lumen] .lm-su-cin > .lm-su-cc:last-child")!.decl;
    expect(foot).toContain(`margin-block-end: -${pad}px`);
    expect(foot).toContain(`inset-block-end: -${pad}px`);
  });
});

describe("the greeting's card", () => {
  it("keeps the gap beside her seal on a short window", () => {
    for (const r of rules(block("(max-height: 800px)"))) if (r.sel === "[data-lumen] .lm-su-hihead") expect(r.decl).not.toContain("gap");
  });

  it("has no sticky foot painted over it", () => {
    const foot = rules(css).find((r) => r.sel === "[data-lumen] .lm-su-cin[data-hello] > .lm-su-cc:last-child")!.decl;
    expect(foot).toMatch(/position:\s*static/);
    expect(foot).toMatch(/background:\s*none/);
  });
});
