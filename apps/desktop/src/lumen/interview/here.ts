// A talk is on the stage and has the window for itself: she sits in it, and what is typed there is typed to her. The
// frame draws no head, no dock and no second copy of her words meanwhile.

import { useEffect, useLayoutEffect, useRef } from "react";
import { create } from "zustand";

export const useTalking = create<{ on: number }>()(() => ({ on: 0 }));

export function useTalkHere(): void {
  useLayoutEffect(() => {
    useTalking.setState((s) => ({ on: s.on + 1 }));
    return () => useTalking.setState((s) => ({ on: s.on - 1 }));
  }, []);
}

/** Escape closes a view that took the room for itself. */
export function useEscape(close: (() => void) | null): void {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !now.current) return;
      e.preventDefault();
      e.stopPropagation();
      now.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
}
