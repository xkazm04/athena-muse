// The person's own colour, as it is offered (ADR 0115): a hue on the OKLCH wheel. How light and how strong it is
// belongs to the palette (theme/palettes.css), so every hue can be read on every ground, and none is ever loud.

import type { MessageKey } from "../locale/t";
import type { AthenaForm } from "../meeting/types";
import type { Accent } from "../prefs";
import type { Palette } from "../theme/palette";

/** Eight that have a name, in the order of the wheel, far enough apart to hang side by side. */
export const HUES: readonly { hue: number; name: MessageKey }[] = [
  { hue: 12, name: "avatar.hue.rose" },
  { hue: 45, name: "avatar.hue.copper" },
  { hue: 86, name: "avatar.hue.amber" },
  { hue: 130, name: "avatar.hue.moss" },
  { hue: 172, name: "avatar.hue.jade" },
  { hue: 228, name: "avatar.hue.sky" },
  { hue: 278, name: "avatar.hue.iris" },
  { hue: 326, name: "avatar.hue.orchid" },
];

/** The hue of each palette's own accent: there the bead rests while the light decides. */
export const OWN_HUE: Record<Palette, number> = { lumen: 211, dune: 178, pearl: 184 };

const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** What a hue is called: the name nearest to it. */
export const hueName = (hue: number): MessageKey => HUES.reduce((best, h) => (apart(h.hue, hue) < apart(best.hue, hue) ? h : best)).name;

/** The colour a form brings along for whoever has chosen none (ADR 0126). Of the others none does: there the light decides. */
export const BRINGS: Partial<Record<AthenaForm, number>> = { battoulah: 300 };

/** What is worn: the person's colour; without one, what her form brings; without that, the palette's own. */
export const wornAccent = (accent: Accent, form: AthenaForm): Accent => (accent === "own" ? (BRINGS[form] ?? "own") : accent);

export function hueOf(accent: Accent, palette: Palette, form: AthenaForm): number {
  const worn = wornAccent(accent, form);
  return worn === "own" ? OWN_HUE[palette] : worn;
}

/** Whose colour it is while the person has chosen none. */
export const ownName = (form: AthenaForm): MessageKey => (form in BRINGS ? "avatar.hue.hers" : "avatar.hue.own");
