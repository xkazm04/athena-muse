// The way for whoever moves the map without a hand on it: Athena while she speaks, and a wish the person said or typed.

import { create } from "zustand";
import type { Lane } from "../above/design";
import { show } from "../views/Switch";
import type { WalkOf } from "./walk";

/** Through what something new touches, where one sees it on all of the design. Each answers which place it came to, or null. */
export interface Through {
  first(kind?: Lane): string | null;
  next(by: 1 | -1): string | null;
  /** The one that is read, left out of the new thing or put back. */
  leaveOut(out: boolean): string | null;
  /** The new thing goes into the design without what was left out, or is left. */
  take(): void;
  leave(): void;
}

/** One decision to read, a branch with what hangs on it, or all of it from afar. */
export type Near = "near" | "area" | "whole";
/** Hers is not kept with the design until the person does something there; what the person wished for is theirs. */
export type Whose = "hers" | "theirs";
export interface Lead {
  /** Once for each answer or wish, before anything else. */
  begin(whose: Whose): void;
  /** Unfolds the way as far as needed, goes there and lights them; what is in sight is only lit. In several
   *  areas that do not fit together they are seen from afar, by a mark and up to six names. None: the light goes out, and
   *  with "whole" all of it is seen. */
  show(ids: readonly string[], near: Near): void;
  depth(d: 1 | 2 | 3): void;
  zoom(by: 1 | -1): void;
  /** Opens the text where it stands; null closes it. */
  read(id: string | null): void;
  /** Only while something new is on the table there. */
  through?(): Through | null;
  /** Part of a window to a side: -1 is left or up; false where all of it is in sight anyway. */
  move?(x: number, y: number): boolean;
  /** What waits for the person, one after the other. */
  walk?(which: WalkOf): void;
  /** The next of what is gone through, or the one before it; false where nothing is. */
  next?(by: 1 | -1): boolean;
  /** Where the person was before. */
  back(): void;
  /** The person has taken the map since it began, or is writing words nobody kept yet. */
  held(): boolean;
}
interface Leads {
  /** Whoever is led now: what lies over the map as long as it is open, else the map. Null while neither stands. */
  lead: Lead | null;
  map: Lead | null;
  over: Lead | null;
}
export const useLead = create<Leads>()(() => ({ lead: null, map: null, over: null }));
/** The map that stands, also while something lies over it: it may come anew under it and does not push it aside. */
export const leadMap = (map: Lead | null): void => useLead.setState((s) => ({ map, lead: s.over ?? map }));
/** What shows the design in place of the map; null when it closes. */
export const leadOver = (over: Lead | null): void => useLead.setState((s) => ({ over, lead: over ?? s.map }));

/** Ms in which the view from above comes, also on a slow computer. */
const COMES = 4000;
let comes = (): void => undefined;
/** Does something on all of the design seen from above, which opens for it where it is not open yet. The last one asked for counts. */
export function fromAbove(then: (lead: Lead) => void): void {
  comes();
  const { over } = useLead.getState();
  if (over) return then(over);
  const off = useLead.subscribe((s) => {
    if (!s.over) return;
    comes();
    then(s.over);
  });
  const late = setTimeout(() => comes(), COMES);
  comes = () => {
    off();
    clearTimeout(late);
    comes = () => undefined;
  };
  show("above");
}
