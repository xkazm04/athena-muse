// A part of a page that is her own ground can have no place for her, as a whole view over it: while it is open she looks
// from the corner, as on other pages. Where she is otherwise follows from the address (pages.ts).

import { useLayoutEffect } from "react";
import { create } from "zustand";

export const useCornered = create<{ by: number }>()(() => ({ by: 0 }));

export function useFromCorner(): void {
  useLayoutEffect(() => {
    useCornered.setState((s) => ({ by: s.by + 1 }));
    return () => useCornered.setState((s) => ({ by: s.by - 1 }));
  }, []);
}
