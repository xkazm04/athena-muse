// A page that is being written, and when a new one may take the place of what is shown: only when nobody types on it,
// nothing on it is open and nothing waits to be kept. The page that is open answers for itself (`answersFor`); where none
// is open nobody is disturbed.

import { useEffect, useRef } from "react";

type Quiet = () => Promise<boolean>;
const open = new Map<string, Quiet>();

/** The page of `space` that is on the stage says whether it can be changed under the person's hands now. */
export function useAnswersFor(space: string, quiet: Quiet): void {
  const now = useRef(quiet);
  now.current = quiet;
  useEffect(() => {
    const mine: Quiet = () => now.current();
    open.set(space, mine);
    return () => void (open.get(space) === mine && open.delete(space));
  }, [space]);
}

export const mayChange = async (space: string): Promise<boolean> => (await open.get(space)?.()) ?? true;

let held = 0;
/** While `on`, something typed here is not kept yet. */
export function useTyped(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    held++;
    return () => void held--;
  }, [on]);
}
export const holdsTyped = (): boolean => held > 0;

/** So long nothing was pressed or typed before a page changes. */
const REST_MS = 3000;
/** An empty field that only has the keyboard is let go after this. */
const LEFT_MS = 20_000;

/** Whether nobody is at what stands in `box`. `touched`: when it was last pressed or typed on. */
export function rests(box: HTMLElement | null, touched: number, now = Date.now()): boolean {
  if (holdsTyped() || now - touched < REST_MS || box?.querySelector("details[open], [role='dialog']")) return false;
  const at = document.activeElement;
  if (!box?.contains(at) || !(at instanceof HTMLElement) || !at.matches("input:not([type='checkbox']), textarea, select")) return true;
  return (at as HTMLInputElement).value === "" && now - touched > LEFT_MS;
}
