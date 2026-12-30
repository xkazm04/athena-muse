import type { Kind, Point } from "./atlas";

export const kind = { clash: "Clash", changes: "Changes", again: "Check again", helps: "Helps", new: "New" };
export const state = { kept: "Decided", draft: "Draft", open: "Open", empty: "Empty" };
export const number = (n: number) => n.toLocaleString("en-US");
const places = (n: number) => n === 1 ? "1 place" : `${number(n)} places`;
const areas = (n: number) => n === 1 ? "1 area" : `${n} areas`;
const count = (n: number, noun: string) => `${number(n)} ${noun}`;
export const w = {
  original: "See original", resume: "Show effects", areaReview: (s: string) => `Review all effects in ${s}`,
  areaHits: (n: number) => n === 1 ? "1 effect here" : `${n} effects here`,
  above: "From above", close: "Back to the map", all: "Whole map", here: "You are here",
  go: "Go here", back: "Back", find: "Find a place", search: "Find by name or words", noMatch: "No places found.",
  select: "Select", addSelection: "Add to selection", done: "Done", clear: "Clear", more: "More", include: "Include", omit: "Leave out",
  leave: "Leave it", take: "Take it", review: "Review & take", impact: "What changes",
  answer: "Answer Athena", say: "Say something to Athena", send: "Send",
  spoken: "Athena is talking about", ask: "Ask about", selected: "Selected",
  overview: "All effects", previous: "Previous", next: "Next", links: "Connections", branch: "Whole branch",
  rests: "Rests on", supports: "Depends on this",
  relation: (way: "rests" | "supports") => way === "rests" ? "rests on" : "is needed by",
  none: "No connections in this direction.", within: "Inside",
  branchHint: "Drag across the branches to select places together. Shift-click to add a place.",
  choose: "Choose places or drag across a branch", closeSearch: "Close search",
  noText: "Nothing written here yet.",
  name: (p: Point) => p.name || state[p.state],
  places, areas, openCount: (n: number) => count(n, "open"), emptyCount: (n: number) => count(n, "empty"),
  changed: (n: number, total: number, a: number, all: number) => `${n} of ${places(total)} · ${a} of ${areas(all)}`,
  reach: (n: number, total: number, added: number) => `${n} of ${number(total)}${added ? ` · ${added} new` : ""}`,
  total: (n: number, all: number) => `${number(n)} of ${places(all)}`,
  takeSome: (n: number) => `Take without ${n}`,
  left: (n: number) => count(n, "left out"),
  chosen: (n: number) => count(n, "selected"),
  about: (n: number) => `Talk about ${places(n)}`,
  steps: (n: number) => n === 1 ? "Direct" : `${n} steps`,
  plus: (n: number) => `+${n} more`, page: (i: number, n: number) => `${i} of ${n}`,
  effects: (k: Kind, n: number) => ({
    clash: n === 1 ? "1 clash" : `${n} clashes`,
    changes: n === 1 ? "1 change" : `${n} changes`,
    again: `${n} to check`, helps: `Helps ${n}`, new: `${n} new`,
  })[k],
  included: (n: number) => count(n, "included"),
  navigate: "Use the arrow keys to move between places. Press Enter to open one or Space to select it.",
};
