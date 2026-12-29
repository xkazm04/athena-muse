// @vitest-environment node
// The page and the script that draws them must know the same matters: one that only the page knows would be offered and
// then break, one that only the script knows would never be shown.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { isMatter, MATTERS } from "./matters";

const being = readFileSync(fileURLToPath(new URL("../../../public/athenas/matter/being.js", import.meta.url)), "utf8");

it("knows the matters its script can draw, and no others", () => {
  const drawn = /const MATTERS = \[([^\]]*)\]/.exec(being)?.[1] ?? "";
  expect([...drawn.matchAll(/'([^']*)'/g)].map((m) => m[1])).toEqual([...MATTERS]);
});

it("takes nothing else for a matter", () => {
  for (const v of ["glass", "", "constructor", undefined, null, 0, ["embers"]]) expect(isMatter(v)).toBe(false);
});
