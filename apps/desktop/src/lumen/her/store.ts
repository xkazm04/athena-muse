// Where she is in the window (ADR 0116). The frame makes her once (Her.tsx); a page gives her a seat (Seat.tsx).
// While there is no seat for her, or she cannot be had, everything on the page is as it was: nothing waits for her.

import { create } from "zustand";
import type { AthenaForm } from "../meeting/types";
import type { Her, SeatId } from "./scene";

export interface HerState {
  her: Her | null;
  /** The seat she can be seen in. */
  seen: SeatId | null;
  /** This form of hers could not be had. */
  missing: AthenaForm | null;
  /** Somebody else than the one who is worn stands there while a page is about her: whoever was just made. */
  guest: AthenaForm | null;
}

export const useHer = create<HerState>()(() => ({ her: null, seen: null, missing: null, guest: null }));
