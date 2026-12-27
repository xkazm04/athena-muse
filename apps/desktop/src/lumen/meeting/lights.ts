// The lights of the meeting are the app's palettes: night is Lumen, dusk is Dune, day is Pearl.

import type { Palette } from "../theme/palette";
import { paletteAt } from "../theme/clock";
import type { Light } from "./types";

export const PALETTE_OF: Record<Light, Palette> = { night: "lumen", dusk: "dune", day: "pearl" };
export const LIGHT_OF: Record<Palette, Light> = { lumen: "night", dune: "dusk", pearl: "day" };

/** From dark to light. */
export const SKY: readonly Light[] = ["night", "dusk", "day"];

export const lightAt = (at: Date): Light => LIGHT_OF[paletteAt(at)];
