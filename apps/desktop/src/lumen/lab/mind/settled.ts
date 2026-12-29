// A press is for what somebody saw under their pointer: what has just slid there, while the hand lay still, takes none.

import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";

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

/** Where the pointer is, and when it last went anywhere by itself. */
const hand = { x: NaN, y: NaN, at: 0 };
const follow = (e: PointerEvent) => {
  if (e.type === "pointermove" && !e.movementX && !e.movementY) return;
  Object.assign(hand, { x: e.clientX, y: e.clientY, ...(e.type === "pointermove" ? { at: Date.now() } : {}) });
};
// a check that only reads the sheets has no window
if (typeof window !== "undefined") for (const type of ["pointermove", "pointerdown"] as const) window.addEventListener(type, follow, true);

/** Ms a question that came by itself is read before a hand that has not moved since can answer it. */
export const READ_FIRST_MS = 1200;
/** Whether a press may answer what came at `came`: a hand that lies still was there before it. */
export const wasRead = (came: number): boolean => hand.at > came || Date.now() - came >= READ_FIRST_MS;

/** Px between a resting pointer and what steps aside for it. */
const ASIDE = 6;
/** What has just come under a resting pointer steps aside: a gap opens there, and nothing stands under the hand. */
export function useAside(list: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const came = Date.now();
    const look = () => {
      if (hand.at > came) return;
      for (const el of (list.current?.children ?? []) as Iterable<HTMLElement>) {
        const b = el.getBoundingClientRect();
        if (hand.x >= b.left && hand.x <= b.right && hand.y >= b.top && hand.y <= b.bottom) return void (el.style.marginBlockStart = `${Math.ceil(hand.y - b.top + ASIDE)}px`);
      }
    };
    look();
    // what stands over it is made shorter or longer once it is drawn
    const id = setTimeout(look, 60);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes
  }, []);
}
