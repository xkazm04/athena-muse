// What the panel and the ground tell each other: that a design stands on the canvas, the way to where her question
// belongs, and the view the person had before they went there.

import { create } from "zustand";
import type { Camera } from "../../canvas/types";

export interface Ground {
  /** Flies to where the question on show belongs; null while no canvas is there. */
  where: (() => void) | null;
  /** The view before that flight, or before a flight of hers: "Back" and Escape bring it again. */
  from: Camera | null;
  /** The part of what she would change that is pointed at, in the list or on the ground: both are lit. */
  part: string | null;
  /** The design whose sentence stood alone on the ground last: what comes first there grows out of it. */
  begun: string | null;
  /** The place in the line under the design where the map puts how much of it is unfolded. */
  foot: HTMLElement | null;
  /** The place over the map where what happened is said; null while something else has it, or no map is there. */
  news: HTMLElement | null;
}
export const useAttention = create<Ground>()(() => ({ where: null, from: null, part: null, begun: null, foot: null, news: null }));
