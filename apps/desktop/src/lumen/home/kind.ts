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

const isKind = (v: unknown): v is HomeKind => (HOMES as readonly unknown[]).includes(v);

function kept(): HomeKind {
  try {
    const v = window.localStorage.getItem(localKey(KEY));
    return isKind(v) ? v : DEFAULT_HOME;
  } catch {
    return DEFAULT_HOME;
  }
}

export const useHomeKind = create<{ kind: HomeKind; choose(kind: HomeKind): void; reread(): void }>()((set) => ({
  kind: typeof window === "undefined" ? DEFAULT_HOME : kept(),
  choose(kind) {
    set({ kind });
    try {
      window.localStorage.setItem(localKey(KEY), kind);
    } catch {
      // storage blocked: it holds for this session only
    }
  },
  reread: () => set({ kind: kept() }),
}));
