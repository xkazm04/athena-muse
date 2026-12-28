// What the person means, decided here without a model, within a millisecond (ADR 0113, 0114). Everything the
// meeting uses of this folder comes through this file.

export { read } from "./read";
export { counts, expected, type Leaning } from "./expected";
export { nameOf, type Called } from "./name";
export { shorten, pictureOf } from "./wish";
export { ABOUT, type About } from "./questions";
export { cap } from "./sentence";
export type { Asked, Choice, Meaning, StepId } from "./types";
