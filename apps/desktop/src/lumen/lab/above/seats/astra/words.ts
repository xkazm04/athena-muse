import type { Kind } from "./review";
import type { AboveState } from "../../design";

export const state: Record<AboveState, string> = { kept: "decided", draft: "proposed", open: "yours to decide", empty: "not written yet" };
export const kind: Record<Kind, string> = { clash: "Clash", changes: "Change", again: "Check again", helps: "Helps", new: "New place" };
export function count(k: Kind, n: number) {
  return {
    clash: n === 1 ? "1 clash" : n + " clashes",
    changes: n === 1 ? "1 change" : n + " changes",
    again: n + " to check",
    helps: n + " helped",
    new: n + " new",
  }[k];
}
export const w = {
  above: "From above",
  ring: (name: string, n: number) => name + ", " + n + " places. Use arrows to explore, Enter to open, plus and minus to zoom, 0 to return.",
  review: (k: Kind) => k === "clash" ? "See clashes" : "Review",
  next: "Next",
  prev: "Previous",
  decide: "Decide",
  back: "Back",
  all: "Whole tree",
  overview: "Overview",
  reviewAgain: "Back to review",
  answer: "Answer Athena",
  leave: "Leave it",
  take: (n: number) => n ? "Take it without " + n : "Take it all",
  omit: "Leave this out",
  restore: "Put this back",
  without: (n: number) => n + " left out",
  reset: "Put all back",
  ask: "Ask Athena",
  about: "Talk about this",
  go: "Go there",
  rests: "Rests on",
  waits: "Waits for this",
  close: "Close",
  more: "Read the proposal",
  progress: (i: number, n: number) => i + " of " + n,
  touched: (n: number) => n === 1 ? "1 place touched" : n + " places touched",
  places: (n: number) => n === 1 ? "1 place" : n + " places",
};
