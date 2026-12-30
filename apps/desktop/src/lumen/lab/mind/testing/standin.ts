// A map that only writes down what it was asked for, made to the promises in lead.ts.

import type { Lead, Through } from "../lead";

export interface StandIn extends Lead {
  /** Every call since the last look at it, as "show near a b". */
  taken(): string[];
  /** The person's hand is on the map. */
  hand(): void;
}
/** `through`: these are what something new touches, in this order. */
export function standIn(through?: readonly string[]): StandIn {
  let calls: string[] = [];
  let hand = false;
  let at = -1;
  const goes = (what: string, to: number): string | null => {
    call("through", what);
    at = to;
    return through?.[at] ?? null;
  };
  const way: Through = {
    first: (kind) => goes(`first ${kind ?? ""}`.trim(), 0),
    next: (by) => goes(`next ${by}`, at + by),
    leaveOut: (out) => (call("through", out ? "out" : "in"), through?.[at] ?? null),
    take: () => call("through", "take"),
    leave: () => call("through", "leave"),
  };
  const call = (...what: unknown[]) => void calls.push(what.filter((w) => w !== "").join(" "));
  return {
    begin: (whose) => {
      hand = false;
      call("begin", whose);
    },
    show: (ids, near) => call("show", near, ids.join(" ")),
    depth: (d) => call("depth", d),
    zoom: (by) => call("zoom", by),
    move: (x, y) => (call("move", x, y), true),
    walk: (which) => call("walk", which),
    next: (by) => (call("next", by), true),
    ...(through ? { through: () => way } : {}),
    read: (id) => call("read", id ?? "nothing"),
    back: () => call("back"),
    held: () => hand,
    taken: () => {
      const all = calls;
      calls = [];
      return all;
    },
    hand: () => void (hand = true),
  };
}
