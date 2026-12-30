// The three layers of colour over a palette (ADR 0127), as the frame wears them. The palette decides ground,
// ink and what a colour means; the person's own colour is the accent (without one, what her form brings, ADR 0131); her
// form is the light behind it all. A project's own stages wear the project's colour instead of both, as they always did.

import type { CSSProperties } from "react";
import { standOf, toneFor } from "../athenas/known";
import { LIGHT_OF } from "../meeting/lights";
import type { AthenaForm, Light } from "../meeting/types";
import type { Accent } from "../prefs";
import type { Palette } from "../theme/palette";
import { signOf } from "./tones";
import { wornAccent } from "./wheel";

export interface Worn {
  "data-palette": Palette;
  "data-her"?: AthenaForm;
  "data-accent"?: "";
  style: CSSProperties;
}

/** Her light, as the frame wears it beside `data-her`. */
function lightOf(form: AthenaForm, light: Light): CSSProperties {
  const tone = toneFor(form, light);
  const [first, second, third, strength] = tone;
  const [sign, coloured] = signOf(tone);
  return { "--lm-her-1": first, "--lm-her-2": second, "--lm-her-3": third, "--lm-her-c": strength, "--lm-her-sign": sign, "--lm-her-sign-c": coloured } as CSSProperties;
}

/** `form`: the one who was chosen. What is worn is the light of the one who stands there. */
export function worn({ palette, form, accent }: { palette: Palette; form: AthenaForm; accent: Accent }): Worn {
  const { who } = standOf(form);
  const hue = wornAccent(accent, who);
  return {
    "data-palette": palette,
    "data-her": who,
    "data-accent": hue === "own" ? undefined : "",
    style: { ...lightOf(who, LIGHT_OF[palette]), ...(hue === "own" ? {} : ({ "--lm-own-hue": hue } as CSSProperties)) },
  };
}
