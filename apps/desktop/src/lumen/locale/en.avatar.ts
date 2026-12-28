// English for her page in the app (docs/features/lumen.md, "Her page"). Keys start with "avatar.". What she says there
// about her forms and the lights are the first meeting's own lines (en.meeting.ts).

import type { Entry } from "./entry";

export const avatar = {
  "avatar.title": "Athena, as you see her",
  "avatar.steps": "What you can choose",
  "avatar.step.form": "Her form",
  "avatar.step.light": "Her light",
  "avatar.step.colour": "Your colour",
  "avatar.done": "Done",
  "avatar.form.here": "With you",

  // she says these
  "avatar.line.colour": "And your colour? It goes on buttons, links and marks.",
  "avatar.line.colour.a": "Good. It's on every page now.",
  "avatar.line.colour.own": "Then the light decides.",
  "avatar.line.colour.hers": "Then wear mine.",

  "avatar.line.undrawn": "This computer can't draw me right now. What you choose here, I keep.",

  "avatar.wheel": "Your colour, along the line",
  "avatar.hues": "Colours with a name",
  "avatar.hue.own": "The light's own",
  "avatar.hue.hers": "Her own",
  "avatar.hue.rose": "Rose",
  "avatar.hue.copper": "Copper",
  "avatar.hue.amber": "Amber",
  "avatar.hue.moss": "Moss",
  "avatar.hue.jade": "Jade",
  "avatar.hue.sky": "Sky",
  "avatar.hue.iris": "Iris",
  "avatar.hue.orchid": "Orchid",

  // what each of the three is for
  "avatar.who.you": "Your colour",
  "avatar.who.you.sub": "Buttons, links and marks. A project keeps its own.",
  "avatar.who.her": "Her form",
  "avatar.who.her.sub": "The glow behind the pages",
  "avatar.who.light": "Her light",
  "avatar.who.light.sub": "The ground, the words and every warning",
  "avatar.sample.place": "Your pages",
  "avatar.sample.words": "The words stay as they are.",
  "avatar.sample.go": "Go on",
  "avatar.sample.later": "Later",
} as const satisfies Record<string, Entry>;
