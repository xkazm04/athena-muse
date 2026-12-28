// The three homes that stand side by side until the person has chosen (ADR 0117), and the page of panels there was
// before them. Each answers another question from another distance: near her, what needs me; at her side, what about
// today; far away, where does everything stand. Which one opens is kept on this computer.

import { create } from "zustand";
import { localKey } from "../../lib/local";

export type Living = "near" | "day" | "far";
export type HomeKind = Living | "panels";

export const HOMES: readonly HomeKind[] = ["near", "day", "far", "panels"];
export const DEFAULT_HOME: HomeKind = "day";
const KEY = "athena.home.kind";
/** The living home that was open last, beside the panels: the way back to her. */
const LIVING_KEY = "athena.home.living";

const isKind = (v: unknown): v is HomeKind => (HOMES as readonly unknown[]).includes(v);

function kept(key = KEY): HomeKind {
  try {
    const v = window.localStorage.getItem(localKey(key));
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

/** From the panels to where she is: the living home they used last. */
export function toHer(): void {
  const last = kept(LIVING_KEY);
  useHomeKind.getState().choose(last === "panels" ? DEFAULT_HOME : last);
}

interface Chosen {
  kind: HomeKind;
  /** The thing they went nearer to, by its key; null when they only went nearer. */
  thing: string | null;
  choose(kind: HomeKind, thing?: string): void;
  reread(): void;
}

export const useHomeKind = create<Chosen>()((set) => ({
  kind: typeof window === "undefined" ? DEFAULT_HOME : kept(),
  thing: null,
  choose(kind, thing) {
    pressed = document.activeElement === document.body ? null : document.activeElement;
    set({ kind, thing: thing ?? null });
    try {
      window.localStorage.setItem(localKey(KEY), kind);
      if (kind !== "panels") window.localStorage.setItem(localKey(LIVING_KEY), kind);
    } catch {
      // storage blocked: it holds for this session only
    }
  },
  reread: () => set({ kind: kept() }),
}));
