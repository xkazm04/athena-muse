// What the window knows of a page before the page is there: whether it has the window for itself, where she is on it,
// who moves its parts, and what the Blueprint chip does. The stand-in (stages.tsx) and the page itself are registered
// with the same entry, so nothing changes in the moment one takes the other's place.
//
// `her` is known from the address on purpose. A page used to say so when it mounted, one commit late: the dock drew
// its corner for that commit, she was taken there, and then went with it. `pages.test.tsx` walks from every page to
// every other and holds each entry against the page that comes.

import type { HerPlace, StageKey, StageOwner } from "./types";

type Known = Pick<StageOwner, "open" | "blueprint"> & Required<Pick<StageOwner, "her">>;

export const PAGES: Record<StageKey, Known> = {
  home: { blueprint: "none", her: ({ version }) => (version === "panels" ? "corner" : "seat") },
  // each version says for itself: one without a <Seat> stays out of this line, and she looks from the corner
  projects: { blueprint: "none", her: ({ version }) => (version === "two" ? "seat" : "corner") },
  many: { blueprint: "none", her: "corner" },
  project: { blueprint: "none", her: "corner" },
  athena: { blueprint: "none", open: true, her: ({ step }) => (step === "days" ? "corner" : "seat") },
  monitoring: { blueprint: "none", open: true, her: "seat" },
  devices: { blueprint: "none", open: true, her: "seat" },
  settings: { blueprint: "none", open: true, her: "seat" },
  avatar: { blueprint: "none", her: "seat" },
  lab: { blueprint: "none", her: "corner" },
  twins: { blueprint: "none", her: "corner" },
  build: { blueprint: "key", her: "corner" },
  use: { blueprint: "panels", her: "corner" },
  develop: { blueprint: "none", her: "corner" },
  // it has her mark on it
  setup: { blueprint: "key", her: "none" },
};

/** Where she is on the page of `owner`. One that does not say has her in the corner. */
export function whereSheIs(owner: Pick<StageOwner, "her"> | undefined, at: { step: string | null; version: string }): HerPlace {
  const her = owner?.her ?? "corner";
  return typeof her === "function" ? her(at) : her;
}
