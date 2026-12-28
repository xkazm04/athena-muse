// Where one is on the page (ADR NEXT-sp): the first view, or one of the whole views over it. Each remembers where on
// the window it was opened from, so that what comes grows out of what was pressed, and the keyboard finds it again.

import { create } from "zustand";

export type View = { kind: "way"; id: string; computer?: string } | { kind: "went" } | { kind: "waits" };
interface Open {
  view: View;
  /** The middle of what was pressed, px of the window. */
  from: [number, number] | null;
  back: string | null;
}

interface Views {
  stack: Open[];
  open(view: View, by?: Element | null): void;
  back(): boolean;
}

export const useViews = create<Views>()((set, get) => ({
  stack: [],
  open(view, by) {
    const r = by?.getBoundingClientRect();
    set({ stack: [...get().stack, { view, from: r ? [r.left + r.width / 2, r.top + r.height / 2] : null, back: by?.getAttribute("data-door") ?? null }] });
  },
  back() {
    const { stack } = get();
    if (!stack.length) return false;
    const { back } = stack[stack.length - 1]!;
    set({ stack: stack.slice(0, -1) });
    // the door it was opened by is drawn again before the keyboard goes there
    if (back) requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>("[data-door]")].find((el) => el.dataset.door === back)?.focus({ preventScroll: true }));
    return true;
  },
}));
