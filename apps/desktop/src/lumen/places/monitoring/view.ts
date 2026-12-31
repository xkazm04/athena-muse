// Where one is on the page (ADR 0197): the first view, or one of the whole views over it. Each remembers where on
// the window it was opened from, so that what comes grows out of what was pressed, and the keyboard finds it again.

import { useEffect } from "react";
import { create } from "zustand";
import type { Measure } from "./model";

export type View = { kind: "way"; id: string } | { kind: "went"; of?: Measure } | { kind: "waits" } | { kind: "load" };
interface Open {
  view: View;
  /** The middle of what was pressed, px of the window. */
  from: [number, number] | null;
  back: string | null;
}

interface Views {
  stack: Open[];
  /** The door the keyboard goes back to, once the page under the whole view is drawn again. */
  door: string | null;
  open(view: View, by?: Element | null): void;
  back(): boolean;
}

export const useViews = create<Views>()((set, get) => ({
  stack: [],
  door: null,
  open(view, by) {
    const r = by?.getBoundingClientRect();
    set({ stack: [...get().stack, { view, from: r ? [r.left + r.width / 2, r.top + r.height / 2] : null, back: by?.getAttribute("data-door") ?? null }] });
  },
  back() {
    const { stack } = get();
    if (!stack.length) return false;
    const { back } = stack[stack.length - 1]!;
    set({ stack: stack.slice(0, -1), door: back });
    return true;
  },
}));

/** After what is under it is drawn: a page that is still hidden takes no focus. */
export function useWayBack(): void {
  const door = useViews((s) => s.door);
  useEffect(() => {
    if (!door) return;
    [...document.querySelectorAll<HTMLElement>("[data-door]")].find((el) => el.dataset.door === door)?.focus({ preventScroll: true });
    useViews.setState({ door: null });
  }, [door]);
}
