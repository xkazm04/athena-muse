// What the person means, decided here without a model, within a millisecond (ADR 0113, 0114). Everything the
// meeting uses of this folder comes through this file.

export { read } from "./read";
export { counts, expected, type Leaning } from "./expected";
export { nameOf, type Called } from "./name";
export { shorten, pictureOf } from "./wish";
export { facts, type Facts, type Project } from "./facts";
export { ABOUT, type About } from "./questions";
export { asks, cap } from "./sentence";
export type { Asked, Choice, Kind, Meaning, StepId } from "./types";
