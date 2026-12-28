// A press is for what somebody saw under their pointer: what has just slid there, while the hand lay still, takes none.

import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";

/** Ms after something moved under a resting pointer before it takes a press. */
export const SETTLES = 700;

/** Whether a press was meant for what is there now. `where`: changes whenever what can be pressed stands elsewhere. */
export function useSettled(where: string): (e: Pick<MouseEvent, "detail">) => boolean {
  const at = useRef({ slid: 0, moved: 0 });
  useLayoutEffect(() => void (at.current.slid = performance.now()), [where]);
  useEffect(() => {
    const on = (e: PointerEvent) => {
      // the ground moving under the hand sends a move too, without any way
      if (e.movementX || e.movementY) at.current.moved = performance.now();
    };
    window.addEventListener("pointermove", on, true);
    return () => window.removeEventListener("pointermove", on, true);
  }, []);
  // a key means what has the focus
  return useCallback((e) => e.detail === 0 || at.current.moved > at.current.slid || performance.now() - at.current.slid >= SETTLES, []);
}
