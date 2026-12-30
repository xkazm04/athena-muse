// English for the Athenas beside the fourteen (docs/features/athenas.md): what one of them says of herself when no line
// came with her, and why somebody else stands where one was chosen. Keys start with "athenas.".

import type { Entry } from "./entry";

export const athenas = {
  "athenas.nameless": "Without a name",

  // she says these, by what she is made of
  "athenas.line.embers": "Embers. When I talk, they glow.",
  "athenas.line.own": "This one is yours.",

  // somebody else stands where she was chosen
  "athenas.chosen": "The one you chose",
  "athenas.why": "{name} can't be shown right now. {reason} Meanwhile you see {other}.",
  "athenas.why.gone": "The files are not on this computer.",
  "athenas.why.broken": "Something in the files can't be drawn.",
  "athenas.why.later": "That needs a later version of the app.",
  "athenas.why.away": "The files haven't arrived yet.",
} as const satisfies Record<string, Entry>;
