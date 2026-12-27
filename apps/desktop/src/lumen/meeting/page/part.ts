// What every part of the page has in hand: what it shows, and whom it tells what the person did.

import { useEffect, useRef, type RefObject } from "react";
import { useStore } from "zustand";
import { dirOf, getLocale, wordsDir } from "../../locale/t";
import type { Meeting } from "../talk";
import type { View, ViewStore } from "../view";

export interface Part {
  view: ViewStore;
  /** Null until the stage stands. What the page shows until then answers to nothing. */
  meeting: Meeting | null;
}

export const useView = <T,>(view: ViewStore, read: (v: View) => T): T => useStore(view, read);

/** What is shown stays readable while it fades: the last thing there was, and whether it is still there. */
export function useLast<T>(now: T | null): { last: T | null; on: boolean } {
  const kept = useRef<T | null>(null);
  if (now !== null) kept.current = now;
  return { last: kept.current, on: now !== null };
}

/** A button that is touched does not keep the keyboard: Space and Enter still belong to her afterwards. */
export const noFocus = (e: { preventDefault(): void }): void => e.preventDefault();

/** A field that hangs there to be filled is ready the moment it does, for a paste as well as for a first
 *  letter; unless the person is writing to her already. */
export function useReady(field: RefObject<HTMLElement>, down: boolean): void {
  useEffect(() => {
    const at = document.activeElement;
    if (down && !(at instanceof HTMLInputElement && at.value)) field.current?.focus({ preventScroll: true });
  }, [down, field]);
}

/** The direction of words that may be in any language. A page that reads from the right has sentences of its
 *  own that begin with a Latin name, and they read from the right too: only words without one Arabic letter
 *  turn around there. */
export const dirFor = (text: string | null | undefined): "auto" | undefined => (dirOf(getLocale()) === "rtl" ? wordsDir(text) : "auto");

/** The direction of the page's own words, for a part that is counted from the left whichever way they run. */
export const ownDir = (): "ltr" | "rtl" => dirOf(getLocale());

/** The place of a thing in a row, for what comes in one after the other. */
export const nth = (i: number) => ({ "--lm-mt-i": i }) as Record<string, number>;
