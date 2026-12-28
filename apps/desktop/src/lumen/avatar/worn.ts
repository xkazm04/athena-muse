// The three layers of colour over a palette (ADR 0122), as the frame wears them. The palette decides ground,
// ink and what a colour means; the person's own colour is the accent (without one, what her form brings, ADR 0126); her
// form is the light behind it all. A project's own stages wear the project's colour instead of both, as they always did.

import type { CSSProperties } from "react";
import type { AthenaForm } from "../meeting/types";
import { LIGHT_OF } from "../meeting/lights";
import type { Accent } from "../prefs";
import type { Palette } from "../theme/palette";
import { lightOf } from "./tones";
import { wornAccent } from "./wheel";

export interface Worn {
  "data-palette": Palette;
  "data-her"?: AthenaForm;
  "data-accent"?: "";
  style: CSSProperties;
}

export function worn({ palette, form, accent }: { palette: Palette; form: AthenaForm; accent: Accent }): Worn {
  const hue = wornAccent(accent, form);
  return {
    "data-palette": palette,
    "data-her": form,
    "data-accent": hue === "own" ? undefined : "",
    style: { ...lightOf(form, LIGHT_OF[palette]), ...(hue === "own" ? {} : ({ "--lm-own-hue": hue } as CSSProperties)) },
  };
}
