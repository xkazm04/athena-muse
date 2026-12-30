// What the view from above says. English only for now; whole sentences, as functions of their numbers.

import type { AboveState, ImpactHow } from "../../design";

const many = (n: number, one: string, more: string): string => `${n.toLocaleString("en")} ${n === 1 ? one : more}`;

export const W = {
  stage: "The whole design from above. The arrow keys move over it, Enter reads a place, Control and Enter goes there",
  back: "Back to the map",
  all: "The whole design",
  field: "Say something, or find a place",
  fieldAbout: "Say something",
  fieldIn: (name: string): string => `Say something about ${name}`,
  of: (some: number, all: number): string => `${some} of ${all.toLocaleString("en")}`,
  answer: "Answer her",
  send: "Say it",
  found: (n: number): string => (n === 0 ? "No place has these words. Enter says them to her." : `${many(n, "place has", "places have")} these words. Enter says them to her.`),
  about: (names: readonly string[]): string => {
    if (names.length < 2) return names[0] ?? "";
    return `${names.length} places`;
  },
  aboutLead: "About",
  clear: "Not about these",
  places: (n: number): string => many(n, "place", "places"),
  state: { open: (n: number) => `${n} open`, empty: (n: number) => `${n} empty`, draft: (n: number) => `${n} not confirmed`, kept: (n: number) => `${n} settled` } satisfies Record<AboveState, (n: number) => string>,
  one: { open: "Only you can decide it", empty: "Nobody wrote it yet", draft: "Not confirmed yet", kept: "Settled" } satisfies Record<AboveState, string>,
  go: "Go there",
  inside: "Look inside",
  you: "You are here",
  how: { clash: (n: number) => many(n, "clashes", "clash"), changes: (n: number) => many(n, "changes", "change"), again: (n: number) => `${n} to look at again`, helps: (n: number) => many(n, "gets better", "get better") } satisfies Record<ImpactHow, (n: number) => string>,
  hit: { clash: "Clashes", changes: "Changes", again: "To look at again", helps: "Gets better" } satisfies Record<ImpactHow, string>,
  fresh: (n: number): string => `${n} new`,
  freshOne: "New",
  more: (n: number): string => `and ${n} more under it`,
  out: "Leave this out",
  in: "Take this too",
  take: (without: number): string => (without ? `Take it without ${without}` : "Take it"),
  stays: "The question stays open",
  leave: "Leave it",
  youSaid: (words: string): string => `You said: ${words}`,
  sum: (counts: Record<ImpactHow, number>, fresh: number, places: number): string =>
    `It touches ${many(counts.clash + counts.changes + counts.again + counts.helps, "place", "places")} of ${places.toLocaleString("en")}: ${counts.clash} clash, ${counts.changes} change, ${counts.again} to look at again, ${counts.helps} get better. ${many(fresh, "place", "places")} would be new.`,
  on: "It rests on this",
  by: "This rests on it",
  ties: (on: number, by: number, far: number): string => {
    const parts = [on ? `rests on ${on}` : "", by ? `${by} ${by === 1 ? "rests" : "rest"} on it` : "", far ? `${far} further on` : ""].filter(Boolean);
    const line = parts.join(", ");
    return line && line.charAt(0).toUpperCase() + line.slice(1);
  },
  inArea: (name: string, area: string): string => `${name}, in ${area}`,
};
