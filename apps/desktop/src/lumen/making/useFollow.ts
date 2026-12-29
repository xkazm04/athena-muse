// Whoever goes through the page by keyboard is taken along (ADR 0192): when what they pressed is gone because the
// page went on, the focus is on the first thing one can press there. A hand on the mouse is left alone.

import { useEffect, useRef, type RefObject } from "react";

export function useFollow(root: RefObject<HTMLElement>, key: string): void {
  const byKey = useRef(false);
  useEffect(() => {
    const keyed = () => (byKey.current = true);
    const handed = () => (byKey.current = false);
    addEventListener("keydown", keyed, true);
    addEventListener("pointerdown", handed, true);
    return () => {
      removeEventListener("keydown", keyed, true);
      removeEventListener("pointerdown", handed, true);
    };
  }, []);
  useEffect(() => {
    // what hangs from the line is there after two pictures, rolled up or not
    const timer = setTimeout(() => {
      const at = document.activeElement;
      if (!byKey.current || (at && at !== document.body)) return;
      root.current?.querySelector<HTMLElement>(":is(.lm-mk-answers, .lm-mk-round, .lm-mk-under, .lm-mk-yours) :is(button, input):not(:disabled):not([tabindex='-1'])")?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [root, key]);
}
