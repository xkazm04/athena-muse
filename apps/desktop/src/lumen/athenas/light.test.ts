// @vitest-environment node
// The light behind the app while a package is worn. A stranger chooses its three hues, so it is held here at every hue
// there is, and not only at those of the fourteen (gates/worn.test.ts): no word may be taken away from the page. The
// other half takes the hues out of a picture; the pictures are painted here.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LIGHT_OF } from "../meeting/lights";
import type { Palette } from "../theme/palette";
import { huesOf, oklch, type Picture, STRENGTH, toneOf } from "./light";
import { manifestFor } from "./testing/packages";

type Rgb = [number, number, number];

/** A colour of the wheel on this screen; what lies outside of it is cut off, as the browser does. */
function shown(l: number, c: number, h: number): Rgb {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const [x, y, z] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3) as Rgb;
  const lin = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
  return lin.map((v) => Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))) as Rgb;
}

describe("the hues of a package", () => {
  const css = readFileSync(fileURLToPath(new URL("../theme/palettes.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector: string): Record<string, string> => {
    const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === selector);
    return Object.fromEntries(found.flatMap((m) => [...m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1]!, d[2]!.trim()])));
  };
  const hex = (v: string): Rgb => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as Rgb;
  const lum = (c: Rgb): number => c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contrast = (a: Rgb, b: Rgb): number => {
    const [low, high] = [lum(a), lum(b)].sort((x, y) => x - y) as [number, number];
    return (high + 0.05) / (low + 0.05);
  };

  it.each(["lumen", "dune", "pearl"] as Palette[])("take no word away in %s, whichever they are", (p) => {
    const at = p === "lumen" ? "[data-lumen]" : `[data-lumen][data-palette="${p}"]`;
    const v = { ...rule("[data-lumen]"), ...rule(at), ...rule("[data-lumen][data-her]"), ...rule(`${at}[data-her]`) };
    const ground = hex(v["--lm-bg"]!);
    const share = Number(v["--lm-aurora-opacity"]);
    const least = { ink: 99, others: 99 };
    for (let hue = 0; hue < 360; hue++) {
      const [h1, h2, h3, strength] = toneOf(manifestFor(undefined, { hues: [hue, hue, hue] }), LIGHT_OF[p])!;
      for (const [n, h] of [h1, h2, h3].entries()) {
        const m = /^oklch\(([\d.]+) calc\(([\d.]+) \* var\(--lm-her-c, 1\)\).* \/ ([\d.]+)\)$/.exec(v[`--lm-aurora-${n + 1}`]!)!;
        const light = shown(Number(m[1]), Number(m[2]) * strength, h);
        // where it is brightest, with nothing over it: worse than any place on the page
        const lit = ground.map((g, i) => g + ((v["--lm-aurora-blend"] === "multiply" ? g * light[i]! : 1 - (1 - g) * (1 - light[i]!)) - g) * Number(m[3]) * share) as Rgb;
        least.ink = Math.min(least.ink, contrast(hex(v["--lm-ink"]!), lit));
        for (const ink of ["--lm-ink2", "--lm-ink3"]) least.others = Math.min(least.others, contrast(hex(v[ink]!), lit));
      }
    }
    expect(least.ink).toBeGreaterThanOrEqual(7);
    expect(least.others).toBeGreaterThanOrEqual(4.5);
  });

  it("leave the palette its own light when there are none, and hardly colour it for one in silver", () => {
    const { made } = manifestFor();
    expect(toneOf(manifestFor(undefined, { hues: undefined }), "night")).toBeNull();
    expect(toneOf(manifestFor(), "day")).toEqual([42, 58, 30, STRENGTH.day]);
    expect(toneOf(manifestFor(undefined, { made: { ...made!, colour: "silver" } }), "night")![3]).toBeLessThan(STRENGTH.night / 2);
  });
});

describe("the hues out of a picture", () => {
  /** A black picture with a share of each colour in it. */
  const painted = (...parts: [share: number, colour: Rgb][]): Picture => {
    const [width, height] = [100, 100];
    const data = new Uint8ClampedArray(width * height * 4);
    let at = 0;
    for (const [share, colour] of parts) for (const end = at + share * width * height; at < end; at++) data.set([...colour.map((v) => v * 255), 255], at * 4);
    for (; at < width * height; at++) data[at * 4 + 3] = 255;
    return { data, width, height };
  };
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

  it("find a hue where it is on the wheel", () => {
    for (const h of [5, 120, 250, 355]) expect(near(oklch(...(shown(0.6, 0.1, h).map((v) => v * 255) as Rgb))[2], h)).toBeLessThan(1);
  });

  it("are her colours, the largest first", () => {
    const [first, second, third] = huesOf(painted([0.3, shown(0.65, 0.12, 40)], [0.15, shown(0.65, 0.12, 300)], [0.08, shown(0.65, 0.12, 150)]))!;
    expect(near(first, 40)).toBeLessThan(3);
    expect(near(second, 300)).toBeLessThan(3);
    expect(near(third, 150)).toBeLessThan(3);
  });

  it("are one colour turned a little when she has only one, also over the end of the wheel", () => {
    const [first, second, third] = huesOf(painted([0.3, shown(0.6, 0.12, 355)]))!;
    expect(near(first, 355)).toBeLessThan(3);
    for (const h of [second, third]) {
      expect(near(h, first)).toBeGreaterThan(8);
      expect(near(h, first)).toBeLessThan(25);
    }
    for (const h of [first, second, third]) expect(h >= 0 && h < 360 && Number.isInteger(h)).toBe(true);
  });

  it("are none for a picture without any colour, and a speck of another colour is not one of hers", () => {
    expect(huesOf(painted([0.4, [0.7, 0.7, 0.7]]))).toBeNull();
    const [, second] = huesOf(painted([0.4, shown(0.6, 0.12, 40)], [0.005, shown(0.6, 0.12, 200)]))!;
    expect(near(second, 200)).toBeGreaterThan(60);
  });
});
