// The way for whoever moves the map without a hand on it: Athena while she speaks, and a wish the person said or typed.

import { create } from "zustand";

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
