// The map's words as the bench says them. In the app they come from the catalog, in the language of the page.

import type { MapWords } from "../../src/lumen/lab/map/words";

export const WORDS: MapWords = {
  picked: (n) => `${n} picked`,
  move: "Move",
  ask: "Ask Athena about these",
  out: "Take out",
  write: "A new thought",
  reword: (name) => `The words of ${name}`,
  name: "Its name",
  text: "What it says",
  into: (area) => `Goes to ${area}`,
  keep: "Keep",
  lose: "Throw away what you wrote?",
  drop: "Throw away",
  stay: "Write on",
  find: "Find in this design",
  hits: (nth, count) => (!count ? "Nothing fits" : nth ? `${nth} of ${count}` : `${count} found`),
  before: "The one before",
  next: "The next one",
  close: "Close",
  zoom: "How near",
  farther: "Further away",
  percent: (n) => `${n} %`,
  full: "To 100 %",
  closer: "Nearer",
  all: "All of it",
  back: "Back to the design",
  more: (n) => `and ${n} more`,
};
