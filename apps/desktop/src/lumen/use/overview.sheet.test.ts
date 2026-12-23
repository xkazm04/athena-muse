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
  it("grows the collage's rows to their tiles, so a full collage scrolls instead of cutting the labels' tops", () => {
    // played: rows held at 3.4em in a panel of two stage rows, so a tile's start was cut off at the top
    expect(rule(".lm-ov-collage")).toMatch(/grid-auto-rows: minmax\(min-content, auto\)/);
    expect(rule(".lm-ov-collage")).toMatch(/overflow: auto/);
    expect(rule(".lm-ov-collage")).toMatch(/flex-grow: 1/); // it fills its panel: a dear line's tile keeps its height
    expect(rule(".lm-ov-cell")).toMatch(/min-block-size: 3\.4em/); // a short tile's floor, kept
    expect(rule(".lm-ov-tile")).toMatch(/justify-content: safe flex-end/); // with too little room, its start shows
  });

  it("wraps the label to two lines with an ellipsis after the second, and keeps the group head off it", () => {
    const label = rule(".lm-ov-label");
    expect(label).toMatch(/-webkit-line-clamp: 2/);
    expect(label).toMatch(/display: -webkit-box/);
    expect(label).toMatch(/overflow: hidden/);
    expect(label).toMatch(/flex-shrink: 0/);
    expect(rule(".lm-ov-group")).toMatch(/flex-shrink: 0/); // its own line above, never squeezed onto the label
  });
});
