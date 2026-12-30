// An answer of the daemon that outlives the page it was read for. A page that comes back finds it and is drawn from it at
// once; it is read again only when it may have changed, and then behind the page, once that stands.
//
//   const ways = held({ read: () => api.usageAcross(), changes: (moved) => ..., good: 60_000 });
//   useHeld(ways)                 { value, problem } while it is shown; draws again only when the answer says something else
//   ways.hold()                   the same without a component; answers how it is let go
//   ways.refresh()                after a write of this window's: a new read now, and the one on its way counts for nothing
//   ways.put(value)               an answer that came another way (a write's own)
//
// - Nobody has it yet: it is read at once. It is there: nothing is read, unless the daemon said meanwhile that it changed,
//   or it is older than `good`. Then `value` is the old one until the new one is there (lumen/motion/turns.ts).
// - `changes` is followed from the first holder on and never let go, so what changed while nobody looked is known.
// - While it is held it is read again on each such word, and when `good` is over, if somebody can see the window.
// - A read that failed keeps the value and says why in `problem`; it is tried again as if the answer were old.
// - One read at a time, and never an older answer over a newer one: that is `createMirror`'s.

import { useEffect } from "react";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import { afterStanding } from "../lumen/motion/turns";
import { alike } from "./kept";
import { createMirror } from "./mirror";

export interface HeldState<T> {
  /** null until it was answered once. */
  value: T | null;
  /** Why the last read failed; null when it did not. */
  problem: unknown;
}

export interface HeldHow<T> {
  read: () => Promise<T>;
  /** Calls `moved` whenever the daemon says it changed; answers its stop. */
  changes?: (moved: () => void) => () => void;
  /** An answer is good for so long without a word of the daemon (ms). Not given: until there is one. */
  good?: number | (() => number);
}

export interface Held<T> {
  /** What is there, held or not. */
  state: UseBoundStore<StoreApi<HeldState<T>>>;
  hold(): () => void;
  refresh(): Promise<void>;
  put(value: T): void;
  /** For tests: as before anybody asked. */
  reset(): void;
}

export function held<T>({ read, changes, good }: HeldHow<T>): Held<T> {
  const state = create<HeldState<T>>()(() => ({ value: null, problem: null }));
  let holders = 0;
  /** It was read, or tried, at that moment. */
  let at = 0;
  let old = true;
  let beat: ReturnType<typeof setTimeout> | undefined;
  let follows: (() => void) | undefined;
  let renews: (() => void) | undefined;

  const life = () => (typeof good === "function" ? good() : (good ?? Infinity));
  const answered = (next: HeldState<T>) => {
    at = Date.now();
    const was = state.getState();
    if (was.value !== next.value || was.problem !== next.problem) state.setState(next);
    clock();
  };

  const mirror = createMirror<T>({
    read: () => {
      old = false; // what changes from here on makes it old again
      return read();
    },
    apply: (answer) => answered({ value: alike(state.getState().value, answer), problem: null }),
    onFail: (problem) => {
      old = true;
      answered({ value: state.getState().value, problem });
    },
    now: Date.now,
    rereadMinMs: 0,
  });

  /** Reads it again behind the page. Asked for several times before it is done, it is done once. */
  function renew(): void {
    if (renews) return;
    let now = false;
    const off = afterStanding(() => {
      now = true;
      renews = undefined;
      if (holders) mirror.nudge();
    });
    if (!now) renews = off;
  }
  const due = () => old || Date.now() - at >= life();
  const look = () => {
    if (holders && !document.hidden && due()) renew();
  };
  function clock(): void {
    clearTimeout(beat);
    const left = at + life() - Date.now();
    if (holders && Number.isFinite(left)) beat = setTimeout(look, Math.max(0, left));
  }

  return {
    state,
    hold() {
      follows ??= changes?.(() => {
        old = true;
        if (holders) renew();
      });
      if (++holders === 1) document.addEventListener("visibilitychange", look);
      if (state.getState().value === null) void mirror.load();
      else if (due()) renew();
      clock();
      let on = true;
      return () => {
        if (!on) return;
        on = false;
        if (--holders) return;
        clearTimeout(beat);
        renews?.();
        renews = undefined;
        document.removeEventListener("visibilitychange", look);
      };
    },
    refresh: () => mirror.refresh(),
    put(value) {
      mirror.reset(); // a read on its way knows nothing of it
      old = false;
      answered({ value: alike(state.getState().value, value), problem: null });
    },
    reset() {
      mirror.reset();
      renews?.();
      follows?.();
      clearTimeout(beat);
      document.removeEventListener("visibilitychange", look);
      [holders, at, old, renews, follows] = [0, 0, true, undefined, undefined];
      state.setState({ value: null, problem: null });
    },
  };
}

/** Holds it while the component is there, and answers what is there. */
export function useHeld<T>(one: Held<T>): HeldState<T> {
  useEffect(() => one.hold(), [one]);
  return one.state();
}
