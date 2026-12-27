// English for her forms. Keys start with "meet.".

import type { Entry } from "./entry";

export const meeting = {
  "meet.form.flock": "Flock",
  "meet.form.breath": "Breath",
  "meet.form.narrator": "Narrator",
  "meet.form.stone": "Stone",
  "meet.form.starlight": "Starlight",
  "meet.form.sky": "Sky",
  "meet.form.glass": "Glass",
  "meet.form.eclipse": "Eclipse",
  "meet.form.frost": "Frost",
  "meet.form.ink": "Ink",
  "meet.form.first": "First Athena",
} as const satisfies Record<string, Entry>;
