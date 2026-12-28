// A map that only writes down what it was asked for, made to the promises in lead.ts.

import type { Lead } from "../lead";

export interface StandIn extends Lead {
  /** Every call since the last look at it, as "show near a b". */
  taken(): string[];
  /** The person's hand is on the map. */
  hand(): void;
}
export function standIn(): StandIn {
  let calls: string[] = [];
  let hand = false;
  const call = (...what: unknown[]) => void calls.push(what.filter((w) => w !== "").join(" "));
  return {
    begin: (whose) => {
      hand = false;
      call("begin", whose);
    },
    show: (ids, near) => call("show", near, ids.join(" ")),
    depth: (d) => call("depth", d),
    zoom: (by) => call("zoom", by),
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
