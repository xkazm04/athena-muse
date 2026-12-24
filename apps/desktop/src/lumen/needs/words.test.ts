// @vitest-environment node
// Her kept answer never cuts a table sideways (character shots 21, 22, 31: the Spanish project's "The
// answer you kept" drew a five-column table past the panel's edge, and her words with it). Her words may
// grow no wider than the panel that holds them, however wide a table in them is, so the table scrolls in
// its own frame (`.prose-table`, overflow-x auto). jsdom lays nothing out, so the rule is read where it
// is written; the before and after shots show it drawn.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { leadOf } from "./page";

const sheet = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
/** The block of the rule whose whole selector is `selector`. */
const rule = (css: string, selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

describe("her kept answer's words", () => {
  it("grow no wider than their panel, so a wide table scrolls inside its own frame", () => {
    const words = rule(sheet("./needs.css"), "[data-lumen] .lm-on-words");
    expect(words).toMatch(/max-inline-size: min\(70ch, 100%\);/);
    expect(words).toMatch(/min-inline-size: 0;/);
    expect(rule(sheet("../../ui/prose.css"), ".prose-table")).toMatch(/overflow-x: auto;/);
  });
});

describe("her words beside a question", () => {
  it("are their first whole sentences, never a line cut mid-phrase (UI night: clamped at four lines)", () => {
    const said = "The estimate comes from asking prices. Sale prices often end lower. I assumed personal ownership and no balcony, which would move it most of all.\n\nMore later.";
    expect(leadOf(said, 80)).toBe("The estimate comes from asking prices. Sale prices often end lower.");
    // one sentence at least, however long, and none when the lead is all of them
    expect(leadOf("One long sentence with no end in sight at all.", 10)).toBeNull();
    expect(leadOf("A first long sentence here. And a second.", 10)).toBe("A first long sentence here.");
    expect(leadOf("Short. Words.")).toBeNull();
    expect(leadOf("هذا تقدير أولي؟ نعم.", 12)).toBe("هذا تقدير أولي؟");
  });
});
