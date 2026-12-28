// The look both windows paint (ADR 0012): the theme, the text size, calm motion and the palette (ADR
// 0082). The daemon holds the rows; each window reads them at boot and repaints on the `settings`
// event, so a choice made in one window lands in the other at once. This file is the one writer of
// `data-type-scale`, `data-motion` and `data-palette`; the theme goes through the theme's own `applyTheme`.
// How much is drawn (ADR 0120) goes through tier.ts, which writes `data-tier`.
// The look's other rows, who decides the light and her form (ADR 0109) and the person's own colour (ADR 0127, left out
// until somebody chooses one), are read where they are used.

import type { Effects, Look, MotionChoice, Palette, ThemeChoice, TypeScale } from "../lib/contract";
import { applyTheme } from "../theme";
import { drawAs } from "./tier";
import "./look.css";

export const DEFAULT_LOOK: Look = {
  theme: "auto",
  type_scale: "standard",
  motion: "system",
  palette: "lumen",
  light_by: "hand",
  form: "flock",
  effects: "auto",
};

export const THEME_CHOICES: readonly ThemeChoice[] = ["auto", "dark", "light"];
export const TYPE_SCALES: readonly TypeScale[] = ["standard", "large", "largest"];
export const MOTION_CHOICES: readonly MotionChoice[] = ["system", "calm"];
export const EFFECTS_CHOICES: readonly Effects[] = ["auto", "full", "light"];
export const PALETTES: readonly Palette[] = ["lumen", "pearl", "dune"];

/** Paint a look on this window. A missing look paints the defaults. */
export function applyLook(look: Look | null | undefined): void {
  const chosen = look ?? DEFAULT_LOOK;
  applyTheme(chosen.theme);
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-type-scale", chosen.type_scale);
  root.setAttribute("data-motion", chosen.motion);
  root.setAttribute("data-palette", chosen.palette ?? DEFAULT_LOOK.palette);
  drawAs(chosen.effects);
}

/** Calm is chosen here, or the system asks for reduced motion: either stills what moves. */
export function motionStilled(): boolean {
  if (typeof document !== "undefined" && document.documentElement.getAttribute("data-motion") === "calm") return true;
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}
