// What closing the window does while something keeps running (tray.rs): the shell says the window was asked to
// close, and this one asks the person once and keeps what they chose on this computer.

import { create } from "zustand";
import * as api from "../../lib/api";
import { localKey } from "../../lib/local";
import { isTauri } from "../../lib/windows";

/** She goes on without the window, or stops with it. */
export type Choice = "on" | "quit";
/** `heard`: the window has the question, so the shell waits; the other two end it. */
type Answer = "heard" | "away" | "quit";

const KEY = "athena.lumen.closing";

function kept(): Choice | null {
  try {
    const was = window.localStorage.getItem(localKey(KEY));
    return was === "on" || was === "quit" ? was : null;
  } catch {
    return null;
  }
}

function keep(choice: Choice | null): void {
  try {
    if (choice) window.localStorage.setItem(localKey(KEY), choice);
    else window.localStorage.removeItem(localKey(KEY));
  } catch {
    // storage blocked: it is asked again the next time
  }
}

/** Tells the shell. Outside the app there is no window to close. */
async function tell(answer: Answer): Promise<void> {
  if (!isTauri()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("window_closing", { answer }).catch(() => undefined);
}

const act = (choice: Choice) => tell(choice === "quit" ? "quit" : "away");

interface Closing {
  choice: Choice | null;
  /** What still runs, while the question stands. */
  asks: { schedules: number; projects: number; both?: number; renews?: boolean } | null;
  /** The window was asked to close. Asked again while the question stands, it closes and she goes on. */
  asked: () => Promise<void>;
  choose: (choice: Choice) => void;
  stay: () => void;
  /** The next time is asked again. */
  forget: () => void;
}

export const useClosing = create<Closing>((set, get) => ({
  choice: kept(),
  asks: null,
  asked: async () => {
    const { choice, asks } = get();
    if (choice) return act(choice);
    if (asks) {
      set({ asks: null });
      return act("on");
    }
    void tell("heard");
    try {
      const view = await api.standing();
      const { active, night, both = 0, renews = false } = view;
      if (active || night || both || renews) return set({ asks: { schedules: active, projects: night, both, renews } });
    } catch {
      // busy or coming back: nothing can be said of what runs, and nothing of it is ended
    }
    return act("on");
  },
  choose: (choice) => {
    keep(choice);
    set({ choice, asks: null });
    void act(choice);
  },
  stay: () => set({ asks: null }),
  forget: () => {
    keep(null);
    set({ choice: null });
  },
}));
