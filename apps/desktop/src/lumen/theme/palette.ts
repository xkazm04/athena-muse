// The three palettes (ADR 0086) as the shell names them. The values are in palettes.css; this file only
// lists the choices, their words and the three swatches the Look chip draws.

import "./fonts.css";
import "./tokens.css";
import "./palettes.css";
import "./character.css";
import "./tiers.css";
import type { MessageKey } from "../locale/t";

export type Palette = "lumen" | "pearl" | "dune";
export const PALETTES: readonly Palette[] = ["lumen", "pearl", "dune"];
export const DEFAULT_PALETTE: Palette = "lumen";

export function isPalette(v: unknown): v is Palette {
  return typeof v === "string" && (PALETTES as readonly string[]).includes(v);
}

export interface PaletteInfo {
  name: MessageKey;
  sub: MessageKey;
  /** The palette's own name in Arabic, shown beside the English on the Look chip's choices. Data, not
   *  copy: it stays Arabic in every locale, as a sign does. */
  native?: string;
}

export const PALETTE_INFO: Record<Palette, PaletteInfo> = {
  lumen: { name: "look.lumen", sub: "look.lumen.sub" },
  pearl: { name: "look.pearl", sub: "look.pearl.sub", native: "لؤلؤ" },
  dune: { name: "look.dune", sub: "look.dune.sub", native: "كثبان" },
};
