// Which place stands in the middle of the map, for whoever shows all of the design beside it, and the way to put another there.

import { create } from "zustand";

export interface Standing {
  /** Null while it is the whole design. */
  middle: string | null;
  /** Set by the map that is there. */
  step: ((id: string | null) => void) | null;
}
export const useStanding = create<Standing>()(() => ({ middle: null, step: null }));
