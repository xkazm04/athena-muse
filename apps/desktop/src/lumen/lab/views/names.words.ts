// The words of the lists behind a number, and of taking back; messages (`en.lab.ts`) once a view is chosen.

import { andList } from "../../locale/format";
import { isolated } from "../../locale/t";
import type { ListOf } from "./names";

const many = (n: number, one: string, more: string): string => (n === 1 ? one : more);
/** Names in quotation marks: three of them, and how many others. */
export const quoted = (names: readonly string[], most = 3): string => {
  const q = (n: string) => `“${isolated(n)}”`;
  return names.length <= most ? andList(names.map(q)) : andList([...names.slice(0, most - 1).map(q), `${names.length - most + 1} others`]);
};

export const titleOf = (which: ListOf, n: number): string => {
  if (typeof which === "object") return which.title;
  switch (which) {
    case "again":
      return `${n} to look at again`;
    case "drafts":
      return many(n, "1 draft waits for you", `${n} drafts wait for you`);
    case "loose":
      return `${n} tied to nothing`;
    case "ideas":
      return many(n, "1 idea", `${n} ideas`);
    case "clash":
      return `${n} that do not go together`;
  }
};

export const WHY = {
  changed: (names: readonly string[]) => `${quoted(names)} changed, and this rests on ${many(names.length, "it", "them")}.`,
  gone: (names: readonly string[]) => `It rested on ${quoted(names)}, which ${many(names.length, "is", "are")} out.`,
  /** What a decision said and says now, only where the two differ; `now` is empty for one that is out. */
  became: (was: string, now: string) => (!now ? `It said: ${isolated(was)}` : !was ? `New in it: ${isolated(now)}` : `Before: ${isolated(was)} Now: ${isolated(now)}`),
  against: (names: readonly string[]) => `It does not go with ${quoted(names)}.`,
};

export const LIST = {
  whatChanged: "What changed",
  before: "Before:",
  now: "Now:",
  said: "It said:",
  fresh: "New in it:",
  none: "Nothing is left on this list.",
  holds: "It still holds",
  allHold: (n: number) => many(n, "It still holds", `All ${n} still hold`),
  reword: "Reword",
  /** What rests on it would lose its ground: said before it is pressed. */
  out: (rests: number) => (rests ? `Take out (${rests} ${many(rests, "rests", "rest")} on it)` : "Take out"),
  keep: "Keep",
  leave: "Leave out",
  keepAll: (n: number) => many(n, "Keep it", `Keep all ${n}`),
  take: "Take it in",
  no: "No",
  save: "Save",
  stay: "Leave it as it is",
  elsewhere: "In no area yet",
  name: (name: string) => `New words for ${name}`,
  text: (name: string) => `What ${name} says`,
};

export const BACK = {
  /** The step before the one just taken back, named on the button that takes it back as well. */
  too: (step: string) => (step ? `Take back ${step} too` : "Take back the step before too"),
  again: "Do it again",
  older: (step: string) => (step ? `${step} is from before you opened this today. Take it back all the same?` : "That was before you opened this today. Take it back all the same?"),
  yes: "Take it back",
  no: "Leave it",
  /** Another question came to the front: the one before it is not lost. */
  waits: (ask: string) => `“${isolated(ask)}” waits and comes back after this one.`,
};

export const HAND = {
  out: (names: readonly string[]) => `You took out ${quoted(names)}.`,
  added: (names: readonly string[]) => `You added ${quoted(names)}.`,
  changed: (names: readonly string[]) => `You changed ${quoted(names)}.`,
  holds: (names: readonly string[]) => `You said that ${quoted(names)} still ${many(names.length, "holds", "hold")}.`,
  tied: "You changed what rests on what.",
  settled: (pairs: readonly (readonly [string, string])[]) => pairs.map(([a, b]) => `${quoted([a, b])} no longer clash.`).join(" "),
  back: (names: string) => `Taken back: ${names}.`,
  /** What was taken back is done once more: a thing taken out is out again, so nothing is said to stand. */
  again: (names: string) => (names ? `Done again: ${names}.` : "Done again."),
};
