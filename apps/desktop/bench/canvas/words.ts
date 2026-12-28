// The map's words as the bench says them. In the app they come from the catalog, in the language of the page.

import type { MapWords } from "../../src/lumen/lab/map/words";

export const WORDS: MapWords = {
  picked: (n) => `${n} picked`,
  move: "Move",
  ask: "Ask Athena about these",
  out: "Take out",
};
