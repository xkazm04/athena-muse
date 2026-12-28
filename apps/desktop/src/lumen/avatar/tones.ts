// What her form gives the app (ADR 0122): the light behind it, and nothing else. Three hues for the three
// lights of the aurora, and how strongly they are coloured, read off each form in each light by eye. How dark
// or bright a light is stays with the palette (theme/palettes.css), so no form makes the app darker, and none
// touches words, buttons or what a colour means. The first form keeps every palette as it was before.

import type { CSSProperties } from "react";
import type { AthenaForm, Light } from "../meeting/types";

/** Three hues on the OKLCH wheel, from the largest light to the smallest, and a share of the palette's chroma. */
export type Tone = readonly [first: number, second: number, third: number, strength: number];

export const TONES: Record<AthenaForm, Record<Light, Tone>> = {
  flock: { night: [270, 286, 212, 1], dusk: [58, 180, 82, 1], day: [88, 184, 70, 1] },
  glass: { night: [265, 262, 78, 1], dusk: [264, 262, 74, 0.9], day: [262, 256, 78, 0.8] },
  narrator: { night: [84, 62, 200, 0.45], dusk: [182, 84, 62, 0.6], day: [196, 188, 80, 0.8] },
  sky: { night: [292, 310, 194, 1], dusk: [294, 314, 198, 0.95], day: [300, 316, 205, 0.9] },
  stone: { night: [250, 260, 224, 0.95], dusk: [166, 184, 72, 0.85], day: [190, 198, 76, 0.7] },
  eclipse: { night: [66, 82, 52, 0.95], dusk: [64, 80, 50, 1], day: [78, 70, 60, 0.95] },
  breath: { night: [234, 192, 214, 0.75], dusk: [162, 150, 180, 0.7], day: [196, 178, 202, 0.8] },
  frost: { night: [286, 62, 252, 0.25], dusk: [66, 288, 60, 0.3], day: [286, 66, 252, 0.2] },
  ink: { night: [20, 8, 28, 0.85], dusk: [22, 10, 30, 0.9], day: [18, 8, 26, 0.75] },
  battoulah: { night: [290, 82, 298, 1], dusk: [302, 70, 312, 0.9], day: [286, 78, 300, 0.75] },
  stitches: { night: [282, 300, 86, 0.9], dusk: [318, 82, 296, 0.85], day: [290, 84, 280, 0.65] },
  first: { night: [216, 200, 226, 1], dusk: [192, 206, 72, 0.9], day: [206, 194, 214, 0.9] },
};

/** Her light, as the frame wears it beside `data-her`. */
export function lightOf(form: AthenaForm, light: Light): CSSProperties {
  const [first, second, third, strength] = TONES[form][light];
  return { "--lm-her-1": first, "--lm-her-2": second, "--lm-her-3": third, "--lm-her-c": strength } as CSSProperties;
}
