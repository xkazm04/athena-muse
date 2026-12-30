// Every word of this take. English only while it is a prototype.

import type { Kind } from "./stops";

export const W = {
  /** The five kinds as the key says them, after their number. */
  kind: { clash: "clash", new: "new", changes: "change", again: "to check", helps: "gain" } satisfies Record<Kind, string>,
  how: { clash: "clashes", new: "new", changes: "changes", again: "to check", helps: "gains from it" } satisfies Record<Kind, string>,
  begin: { clash: "See what clashes", new: "See what is new", changes: "See what changes", again: "See what to check", helps: "See what gains" } satisfies Record<Kind, string>,
  kinds: "What it does to the design",
  next: "Next",
  all: "All of it",
  of: (nth: number, n: number) => `${nth} of ${n}`,
  take: "Take it in",
  takeWithout: (n: number) => `Take it in without ${n}`,
  leave: "Leave it",
  answer: "Answer her",
  keep: "Keep it as it is",
  kept: "Stays as it is",
  out: "Not this one",
  gone: "Not taken in",
  undo: "Undo",
  about: "Talk about it",
  go: "Go there",
  rests: (n: number) => `Rests on ${n}`,
  waits: (n: number) => (n === 1 ? "1 rests on it" : `${n} rest on it`),
} as const;
