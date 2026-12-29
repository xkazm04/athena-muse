// What the window knows of a page before the page is there: whether it has the window for itself, where she is on it,
// who moves its parts, and what the Blueprint chip does. The stand-in (stages.tsx) and the page itself are registered
// with the same entry, so nothing changes in the moment one takes the other's place.
//
// `her` is known from the address on purpose. A page used to say so when it mounted, one commit late: the dock drew
// its corner for that commit, she was taken there, and then went with it. `pages.test.tsx` walks from every page to
// every other and holds each entry against the page that comes.

import type { At, By, HerPlace, StageKey, StageOwner } from "./types";

type Known = Pick<StageOwner, "open" | "blueprint"> & Required<Pick<StageOwner, "her" | "entrance">>;

export const PAGES: Record<StageKey, Known> = {
  home: { blueprint: "none", her: ({ version }) => (version === "panels" ? "corner" : "seat"), entrance: ({ version }) => (version === "panels" ? "parts" : "own") },
  // each version says for itself: one without a <Seat> stays out of this line, and she looks from the corner
  projects: { blueprint: "none", her: ({ version }) => (version === "two" ? "seat" : "corner"), entrance: "parts" },
  many: { blueprint: "none", her: "corner", entrance: "parts" },
  project: { blueprint: "none", her: "corner", entrance: "parts" },
  athena: { blueprint: "none", open: true, her: ({ step }) => (step === "days" ? "corner" : "seat"), entrance: "parts" },
  monitoring: { blueprint: "none", open: true, her: "seat", entrance: "parts" },
  devices: { blueprint: "none", open: true, her: "seat", entrance: "parts" },
  settings: { blueprint: "none", open: true, her: "seat", entrance: "parts" },
  avatar: { blueprint: "none", her: "seat", entrance: "own" },
  lab: { blueprint: "none", her: "corner", entrance: "parts" },
  twins: { blueprint: "none", her: "corner", entrance: "parts" },
  build: { blueprint: "key", her: "corner", entrance: "parts" },
  use: { blueprint: "panels", her: "corner", entrance: "parts" },
  develop: { blueprint: "none", her: "corner", entrance: "parts" },
  // it has her mark on it
  setup: { blueprint: "key", her: "none", entrance: "own" },
};

const by = <T extends string>(what: By<T>, at: At): T => (typeof what === "function" ? what(at) : what);

type Says = Pick<StageOwner, "her" | "entrance"> | undefined;

/** Where she is on the page of `owner`. One that does not say has her in the corner. */
export const whereSheIs = (owner: Says, at: At): HerPlace => by(owner?.her ?? "corner", at);

/** Who brings the parts of that page in. */
export const whoBringsIn = (owner: Says, at: At): "parts" | "own" => by(owner?.entrance ?? "parts", at);
