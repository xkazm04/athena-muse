// Every word this take shows or reads aloud that the lab has not got already. English only, plain words; a sentence with a
// number in it is a function of the number.

import type { Lane } from "./light";

const names = (all: readonly string[], most = 3): string => {
  const shown = all.slice(0, most);
  const rest = all.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : (shown[0] ?? "");
};

export const W = {
  /** What a touched place is, over its name. */
  kind: { clash: "Cannot stay as it is", again: "Look at it again", changes: "Has to change", helps: "Gets better", new: "New" } satisfies Record<Lane, string>,
  /** How many of a kind there are: the key at the corner, and the way into each. */
  count: {
    clash: (n) => `${n} cannot stay`,
    again: (n) => `${n} to look at again`,
    changes: (n) => (n === 1 ? "1 has to change" : `${n} have to change`),
    helps: (n) => (n === 1 ? "1 gets better" : `${n} get better`),
    new: (n) => `${n} new`,
  } satisfies Record<Lane, (n: number) => string>,
  touches: "What it touches",
  see: (lane: Lane, n: number) => (lane !== "clash" ? "Go through what it touches" : n === 1 ? "See the clash" : `See the ${n} clashes`),
  nth: (nth: number, n: number) => `${nth} of ${n}`,
  next: "Next",
  whole: "Back to all of it",
  out: "Leave this out",
  back: "Put it back",
  left: "Left out",
  about: "Talk about it",
  take: "Take it",
  takeWithout: (n: number) => `Take it without ${n}`,
  leave: "Leave it",
  waits: (n: number) => (n === 1 ? "1 place waits for it" : `${n} places wait for it`),
  tied: (on: readonly string[], under: number): string => [on.length ? `Rests on ${names(on)}` : "", under ? (under === 1 ? "1 place rests on it" : `${under} places rest on it`) : ""].filter(Boolean).join(". "),
  mini: "All of the design",
};
