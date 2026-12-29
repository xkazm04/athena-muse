// The light behind the app while a package is worn (ADR 0127, 0192). Her manifest says three hues; how dark or
// bright a light is stays with the palette, as for the eleven (avatar/tones.ts). `huesOf` takes the three out of her
// picture when she is made.

import { HUE_MAX, type AthenaManifest } from "../../lib/contract";
import type { Light } from "../meeting/types";
import type { Tone } from "../avatar/tones";

/** How strongly the three are coloured, a share of the palette's chroma: what most of the eleven have in each light.
 *  Not a setting: it goes with the palettes. By day the page has little contrast to spare, and three times as much
 *  colour would take words away from it (light.test.ts, at every hue). */
export const STRENGTH: Readonly<Record<Light, number>> = { night: 0.85, dusk: 0.85, day: 0.75 };
/** Somebody silver or white has hardly a hue, and what little there is must not colour the whole app. */
const PALE = 0.3;

/** Null when her manifest names no hues: then the palette keeps its own light. */
export function toneOf({ hues, made }: AthenaManifest, light: Light): Tone | null {
  if (!hues) return null;
  const pale = made?.colour === "silver" || made?.colour === "white";
  return [hues[0]!, hues[1]!, hues[2]!, pale ? PALE : STRENGTH[light]];
}

// ---------- out of her picture ----------

/** A picture as a canvas hands it out: four numbers a point. */
export interface Picture {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

const ALL = HUE_MAX + 1;
/** So many points are looked at, whatever the size of the picture: more of them change no hue by more than a degree. */
const LOOKED_AT = 60_000;
/** Darker or greyer than this, a point has no hue anybody would name. OKLCH. */
const DARK = 0.18;
const GREY = 0.025;
/** Hues this near are one colour, in degrees. */
const ONE = 14;
/** The second light is another colour of hers when she has one that far away and that strong; else the first, turned. */
const OTHER = { from: 32, share: 0.12 };
const TURNED = 16;

const linear = (v: number): number => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** Lightness, chroma and hue of a colour of the screen. */
export function oklch(r: number, g: number, b: number): readonly [l: number, c: number, h: number] {
  const [x, y, z] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z);
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z);
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const d = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, d), ((Math.atan2(d, a) * 180) / Math.PI + ALL) % ALL];
}

const apart = (a: number, b: number): number => {
  const d = Math.abs(a - b) % ALL;
  return Math.min(d, ALL - d);
};

/** How much of each hue there is in her, every one with its neighbours. */
function wheelOf({ data, width, height }: Picture): Float64Array {
  const wheel = new Float64Array(ALL);
  const step = Math.max(1, Math.floor((width * height) / LOOKED_AT));
  for (let i = 0; i < width * height; i += step) {
    const at = i * 4;
    const [l, c, h] = oklch(data[at]!, data[at + 1]!, data[at + 2]!);
    if (l > DARK && c > GREY) wheel[Math.round(h) % ALL]! += l * c * (data[at + 3]! / 255);
  }
  const soft = new Float64Array(ALL);
  for (let h = 0; h < ALL; h++) for (let d = -2 * ONE; d <= 2 * ONE; d++) soft[h]! += wheel[(h + d + ALL) % ALL]! * Math.exp(-((d / ONE) ** 2));
  return soft;
}

/** The strongest hue that keeps this far from `from`; null when there is none at all. */
function strongest(wheel: Float64Array, from: readonly number[], far: number): number | null {
  let best: number | null = null;
  for (let h = 0; h < ALL; h++) if (wheel[h]! > (best === null ? 0 : wheel[best]!) && from.every((f) => apart(h, f) >= far)) best = h;
  return best;
}

/**
 * The three hues of `manifest.hues`, from the largest light to the smallest: her strongest colour, the next one that
 * is clearly another, and one more. A being of a single colour has it three times, turned a little, as a light that is
 * all one hue looks painted. Null for a picture without any colour.
 */
export function huesOf(picture: Picture): [number, number, number] | null {
  const wheel = wheelOf(picture);
  const first = strongest(wheel, [], 0);
  if (first === null) return null;
  const other = (from: readonly number[], turned: number): number => {
    const found = strongest(wheel, from, OTHER.from);
    return found !== null && wheel[found]! >= wheel[first]! * OTHER.share ? found : (first + turned + ALL) % ALL;
  };
  const second = other([first], TURNED);
  return [first, second, other([first, second], -TURNED)];
}
