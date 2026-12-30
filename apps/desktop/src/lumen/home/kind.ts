// The home she is in, one thing at a time that needs the person, and the page of panels there was before it (ADRs 0117,
// 0214). Which one opens is kept on this computer.

import { create } from "zustand";
import { localKey } from "../../lib/local";

export type HomeKind = "near" | "panels";

export const HOMES: readonly HomeKind[] = ["near", "panels"];
const DEFAULT_HOME: HomeKind = "near";
const KEY = "athena.home.kind";

const isKind = (v: unknown): v is HomeKind => (HOMES as readonly unknown[]).includes(v);

function kept(): HomeKind {
  try {
    const v = window.localStorage.getItem(localKey(KEY));
    return isKind(v) ? v : DEFAULT_HOME;
  } catch {
    return DEFAULT_HOME;
  }
}

/** Where the keyboard was when another home was chosen: it may go with the page it was on. */
let pressed: Element | null = null;

/** It went: the keyboard goes on at the home that was chosen, in the switch that stands now. `last`: nothing more of the
 *  page goes after this. */
export function keepPlace(last: boolean): void {
  const gone = pressed && !pressed.isConnected;
  if (gone || last) pressed = null;
  if (gone && (!document.activeElement || document.activeElement === document.body)) document.querySelector<HTMLElement>('.lm-dist [aria-pressed="true"]')?.focus();
}

/** From the panels to where she is. */
export const toHer = (): void => useHomeKind.getState().choose("near");

interface Chosen {
  kind: HomeKind;
  choose(kind: HomeKind): void;
  reread(): void;
}

export const useHomeKind = create<Chosen>()((set) => ({
  kind: typeof window === "undefined" ? DEFAULT_HOME : kept(),
  choose(kind) {
    pressed = document.activeElement === document.body ? null : document.activeElement;
    set({ kind });
    try {
      window.localStorage.setItem(localKey(KEY), kind);
    } catch {
      // storage blocked: it holds for this session only
    }
  },
  reread: () => set({ kind: kept() }),
}));
