// An Athena being made, as a test has it (ADR 0192).

import type { Making, MakingChosen, MakingPicture } from "../../lib/contract";

export const pictureOf = (id: string, chosen: MakingChosen = { colour: "cyan" }, more: Partial<MakingPicture> = {}): MakingPicture => ({ picture: { src: `/pictures/${id}`, alt: "Simulated" } as MakingPicture["picture"], chosen, ...more });

export const makingOf = (more: Partial<Making> = {}): Making => ({
  space_id: "spc_1",
  recipe: "athena",
  version: 1,
  rev: 5,
  step: "rounds",
  chosen: { colour: "cyan" },
  rounds: [{ n: 1, at: "2026-12-28T10:00:00Z", pictures: [pictureOf("pic_a"), pictureOf("pic_b")] }],
  said: [],
  draws: { by: "scripted", pictures: 4, left: 19 },
  words: "Simulated words",
  can_undo: true,
  ask: { id: "round", text: "Which one is it?", text_code: { code: "makings.ask.round", values: {} }, options: [] },
  ...more,
});
