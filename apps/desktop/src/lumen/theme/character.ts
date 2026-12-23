// A page's character (ADR NEXT-a, docs/features/lumen.md "One look, worn per situation"): the six axes as
// the frame wears them, the palette it may carry (ADR NEXT-n), and the words for each preset and value. The
// values are in character.css (tokens only) and palettes.css (the colours each palette names for warmth and
// material); this file only lists the choices.

import { CHARACTER_PRESETS, type Character, type CharacterAxes, type CharacterPreset } from "../../lib/contract";
import type { MessageKey } from "../locale/t";
import type { Palette } from "./palette";

export type Axis = keyof CharacterAxes;

/** Each axis's values in the order the Look chip offers them, the core's in the middle where it has one. */
export const AXIS_VALUES = {
  warmth: ["warm", "neutral", "cool"],
  voice: ["sans", "serif", "round", "mono"],
  density: ["airy", "even", "compact"],
  shape: ["soft", "even", "crisp"],
  material: ["glass", "paper", "velvet", "grid"],
  tempo: ["calm", "even", "brisk"],
} as const satisfies { [A in Axis]: readonly CharacterAxes[A][] };

export const AXES = Object.keys(AXIS_VALUES) as Axis[];

export const PRESETS = Object.keys(CHARACTER_PRESETS) as CharacterPreset[];

export const AXIS_WORDS: Record<Axis, MessageKey> = {
  warmth: "character.axis.warmth",
  voice: "character.axis.voice",
  density: "character.axis.density",
  shape: "character.axis.shape",
  material: "character.axis.material",
  tempo: "character.axis.tempo",
};

type Value = (typeof AXIS_VALUES)[Axis][number];

export const VALUE_WORDS: Record<Value, MessageKey> = {
  warm: "character.v.warm",
  neutral: "character.v.neutral",
  cool: "character.v.cool",
  sans: "character.v.sans",
  serif: "character.v.serif",
  round: "character.v.round",
  mono: "character.v.mono",
  airy: "character.v.airy",
  even: "character.v.even",
  compact: "character.v.compact",
  soft: "character.v.soft",
  crisp: "character.v.crisp",
  glass: "character.v.glass",
  paper: "character.v.paper",
  velvet: "character.v.velvet",
  grid: "character.v.grid",
  calm: "character.v.calm",
  brisk: "character.v.brisk",
};

export const PRESET_WORDS: Record<CharacterPreset, MessageKey> = {
  celebration: "character.preset.celebration",
  journey: "character.preset.journey",
  ledger: "character.preset.ledger",
  case: "character.preset.case",
  home: "character.preset.home",
  care: "character.preset.care",
  study: "character.preset.study",
  workshop: "character.preset.workshop",
  venture: "character.preset.venture",
  play: "character.preset.play",
};

/** The attributes a frame wears for a character: one per axis, and its palette when it carries one (ADR
 *  NEXT-n: spread after the frame's own `data-palette`, so the page wears it and every other place keeps the
 *  person's); none for no character (the core look). */
export function wornBy(character: Character | undefined): Partial<Record<`data-${Axis}` | "data-palette", string>> {
  if (!character) return {};
  return {
    "data-warmth": character.warmth,
    "data-voice": character.voice,
    "data-density": character.density,
    "data-shape": character.shape,
    "data-material": character.material,
    "data-tempo": character.tempo,
    ...(character.palette ? { "data-palette": character.palette } : {}),
  };
}

/** A preset as a whole character, the person's: its axes, its hue, and its palette when it names one. */
export function fromPreset(preset: CharacterPreset): Character {
  const def = CHARACTER_PRESETS[preset];
  return { preset, ...def.axes, hue: def.hue, by: "person", ...(def.palette ? { palette: def.palette } : {}) };
}

/** A character wearing a palette on its page, or the person's own again (null), the person's choice. */
export function withPalette(character: Character, palette: Palette | null): Character {
  const next: Character = { ...character, by: "person" };
  delete next.why;
  if (palette) next.palette = palette;
  else delete next.palette;
  return next;
}

/** A character with one axis or its hue changed, the person's: the preset stays where it started. */
export function tuned(character: Character, change: Partial<CharacterAxes> & { hue?: number }): Character {
  const next: Character = { ...character, ...change, by: "person" };
  delete next.why;
  return next;
}

/** Whether a character still wears its preset as the table has it, its palette too. */
export function asPreset(character: Character): boolean {
  const def = CHARACTER_PRESETS[character.preset];
  return AXES.every((a) => def.axes[a] === character[a]) && def.hue === character.hue && def.palette === character.palette;
}
