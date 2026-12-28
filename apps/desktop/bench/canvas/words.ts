// The map's words as the bench says them. In the app they come from the catalog, in the language of the page.

import type { MapWords } from "../../src/lumen/lab/map/words";

export const WORDS: MapWords = {
  canvas: (name, n) => `${name}. ${n.areas} areas, ${n.decisions} decisions, ${n.ideas} ideas, ${n.ties} ties`,
  thing: (t) =>
    [
      t.name,
      t.kind === "idea" ? "An idea" : t.state === "draft" ? "Draft" : "Kept",
      t.again && "To look at again",
      t.clash.length > 0 && `Does not fit with ${t.clash.join(", ")}`,
      t.text !== t.name && t.text,
      t.on.length > 0 && `Rests on ${t.on.join(", ")}`,
      t.by.length > 0 && `On it rest ${t.by.join(", ")}`,
    ]
      .filter(Boolean)
      .map((s) => String(s).replace(/[.]$/, ""))
      .join(". "),
  area: (name, count, waits) => `Area ${name}, ${count} in it${waits ? `, ${waits} wait for you` : ""}`,
  moved: (n) => (n === 1 ? "Moved" : `${n} moved`),
  list: (name) => `${name} as a list`,
  open: "Open",
  rewrite: "Change its words",
  addTo: (area) => `Write a new thought in ${area}`,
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
  tidy: "Tidy up",
  undo: "Take the last step back",
  redo: "Do it again",
  back: "Back to the design",
  more: (n) => `and ${n} more`,
};
