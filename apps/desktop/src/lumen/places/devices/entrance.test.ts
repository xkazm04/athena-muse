import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const SHEET = readFileSync(resolve(__dirname, "devices.css"), "utf-8");

/** The rule of exactly this class. */
const ruleOf = (part: string) => new RegExp(`^\\[data-lumen\\] \\.${part} \\{([^}]*)\\}`, "m").exec(SHEET)?.[1] ?? "";

// The page brings its own parts in, on one clock: whatever stands on the line has its turn in this sheet, or it is there
// at once while the rest still comes.
it.each(["lm-dl-line", "lm-dl-row li", "lm-dl-threads path", "lm-dl-threads circle", "lm-dl-together", "lm-dl-head", "lm-dl-whole", "lm-dl-flock path"])("%s comes in by the page's own clock", (part) => {
  expect(ruleOf(part)).toMatch(/animation: lm-dl-(comes|rises) [^;]*backwards;/);
});
