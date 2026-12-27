// @vitest-environment node
// The canvases take their colours from a table, the page from its palettes. Where both draw the same thing, the two
// have to agree: a label's wire and the line are one blue, and what is yours is one amber.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Light } from "../types";
import { COLOURS, type Rgb255 } from "./colours";

const sheet = readFileSync(fileURLToPath(new URL("../../theme/palettes.css", import.meta.url)), "utf8");
const hex = (c: string): Rgb255 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as unknown as Rgb255;

/** What a palette calls a colour. The night stands under the page itself, the others under their names. */
function named(light: Light, name: string): Rgb255 {
  const own = light === "night" ? "[data-lumen]" : `[data-lumen][data-palette="${COLOURS[light].palette}"]`;
  const rules = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selector]) => selector!.replace(/\/\*[\s\S]*?\*\//g, "").trim() === own);
  const value = rules.map(([, , body]) => new RegExp(`--lm-mt-${name}: (#[0-9a-f]{6})`).exec(body!)?.[1]).find(Boolean);
  if (!value) throw new Error(`${own} has no --lm-mt-${name}`);
  return hex(value);
}

describe.each(["night", "dusk", "day"] as const)("the colours of the %s", (light) => {
  const { line, ground } = COLOURS[light];

  it("are the same on the line and on the page", () => {
    expect(line.cool).toEqual(named(light, "cool"));
    expect(line.hot).toEqual(named(light, "hot"));
    expect(line.warm).toEqual(named(light, "you"));
  });

  it("begin and end on the same ground", () => {
    const page = named(light, "bg");
    ground.ground.forEach((v, i) => expect(Math.abs(v * 255 - page[i]!)).toBeLessThan(2));
  });
});
