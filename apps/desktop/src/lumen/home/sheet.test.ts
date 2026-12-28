// @vitest-environment node
// What no page test can see, because jsdom lays nothing out: the sheet her reply hangs on and the line the field is.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./home.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule of that selector, those for a low window too, in their order. */
const rules = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === selector)
    .map((m) => Object.fromEntries([...m[2]!.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()])));
const px = (v: string | undefined) => parseFloat(v ?? "0");

it("lets no line of a long reply show under what she offers, and fades it over that", () => {
  const [sheet, box, ground] = ["", " .lm-tk-begin", " .lm-tk-begin::before"].map((of) => rules(`[data-lumen] .lm-hreply${of}`));
  expect([sheet!.length, box!.length, ground!.length]).toEqual([2, 2, 2]); // a low window has its own
  box!.forEach((rule, i) => {
    const [above, below] = ground![i]!["inset-block"]!.split(" ").map((v) => -px(v));
    // so far the box stands over the sheet's edge, its line with it: the ground goes on under it
    expect(below).toBe(px(sheet![i]!["padding-block"]) + px(rule["inset-block-end"]) + 1);
    // with all her words in sight the fade lies between them and the box, over neither (8 and 5 px: the gap there is)
    expect(px(/ (\d+px)\)$/.exec(ground![i]!["mask-image"]!)?.[1])).toBe(above! - 1);
    expect(above! - 1).toBeLessThanOrEqual(px(rule["margin-block-start"]) + (i ? 5 : 8));
  });
});

it("gives the field a line and no box round it, also while it is typed in", () => {
  expect(rules("[data-lumen][data-home] .lm-field::before")).toEqual([{ display: "none" }]);
});
