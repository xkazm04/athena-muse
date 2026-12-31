// The canvas the one line is on (thread.ts), as large as the window. The line under her own feet is this one, so hers is put
// out while it is here.

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { AthenaIn } from "../../../../main/route";
import { useHer } from "../../../her/store";
import { PLACES } from "../names";
import { type Mark, Thread } from "./thread";
import type { Way } from "./way";

/** Her own line is out for as long as another one carries her. */
export function useOwnLine(): void {
  const her = useHer((s) => s.her);
  useLayoutEffect(() => {
    if (!her) return;
    her.line.jump({ a: 0 });
    return () => her.line.jump({ a: 1 });
  }, [her]);
}

/** Tells where the hand is, over the whole window. */
export function useHand(on: RefObject<{ touch(x: number, y: number): void } | null>): void {
  useEffect(() => {
    const hand = (e: PointerEvent) => on.current?.touch(e.clientX, e.clientY);
    addEventListener("pointermove", hand, { passive: true });
    return () => removeEventListener("pointermove", hand);
  }, [on]);
}

export function Line({ way, marks, near, w, h }: { way: Way; marks?: readonly Mark[]; near: AthenaIn | null; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const thread = useRef<Thread | null>(null);
  useOwnLine();
  useHand(thread);
  useLayoutEffect(() => {
    const it = new Thread(ref.current!);
    thread.current = it;
    return () => it.dispose();
  }, []);
  useLayoutEffect(() => {
    thread.current?.size(w, h);
    thread.current?.lie(way, marks);
  }, [way, marks, w, h]);
  useLayoutEffect(() => thread.current?.point(near ? PLACES.indexOf(near) : -1), [near]);
  return <canvas ref={ref} className="lm-ath-drawn" aria-hidden="true" />;
}
