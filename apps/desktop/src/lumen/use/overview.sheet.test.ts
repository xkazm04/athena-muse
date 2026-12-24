// @vitest-environment node
// What keeps an overview tile's label whole (docs/features/lumen.md "The overview"): layout is not drawn in a
// test, so the collage's sheet is read for the rules that do it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** A rule's declarations in overview.css, by its selector after [data-lumen]: layout is not drawn here, so
 *  what keeps a label whole is read from the sheet. */
const SHEET = readFileSync(fileURLToPath(new URL("./overview.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector: string) => {
  const at = SHEET.indexOf(`[data-lumen] ${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return SHEET.slice(at, SHEET.indexOf("}", at)).replace(/\s+/g, " ");
};

describe("a tile's label is never cut", () => {
  it("draws the collage as a treemap of flat tiles whose words step aside whole, never cut", () => {
    // the owner (UI night): "Card inside cards just don't work well"; played: a tile's price cut to "€16,15"
    const tm = readFileSync(fileURLToPath(new URL("./treemap.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const tile = tm.slice(tm.indexOf("[data-lumen] .lm-tm-tile {"), tm.indexOf("}", tm.indexOf("[data-lumen] .lm-tm-tile {"))).replace(/\s+/g, " ");
    expect(tile).toMatch(/overflow: hidden/); // what does not fit is measured and set aside (treemap.tsx)
    expect(tile).not.toMatch(/border:|box-shadow/); // no card in the panel's card
    expect(tm).toMatch(/:is\(\.lm-tm-group, \.lm-tm-label, \.lm-tm-price\) \{\s*flex: none;/);
    expect(rule(".lm-ov-tile")).toMatch(/justify-content: safe flex-end/); // a map's or board's tile: its start shows
    expect(rule(".lm-ov-tile")).toMatch(/border: 0/);
  });

  it("wraps the label whole, never clamped, and keeps the group head off it (UI night: a booking cut at two lines)", () => {
    const label = rule(".lm-ov-label");
    expect(label).not.toMatch(/line-clamp|overflow: hidden/);
    expect(label).toMatch(/overflow-wrap: anywhere/);
    expect(label).toMatch(/flex-shrink: 0/);
    expect(rule(".lm-ov-group")).toMatch(/flex-shrink: 0/); // its own line above, never squeezed onto the label
  });

  it("opened, lets a list-like graphic run long and a collage keep the panel's height (UI night: opened, it fell to one strip)", () => {
    expect(rule('.lm-ov[data-open]:not([data-kind="collage"])')).toMatch(/block-size: auto/);
    expect(SHEET).not.toMatch(/\.lm-ov\[data-open\] \{/);
    // a board's lines are rows on the panel's ground, never a card each (the dinners' shopping list)
    expect(SHEET).toMatch(/\.lm-ov-col \.lm-ov-tile \{[^}]*border-radius: 0;[^}]*background: transparent;/);
  });
});
