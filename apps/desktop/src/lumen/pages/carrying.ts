// What the person entered is carried on to every other place it changes, once they have stopped for a moment. The
// entries wait here until then; one call at a time, and what comes while it runs goes with the next.

import { useCallback, useEffect, useRef } from "react";
import * as api from "../../lib/api";
import type { PageCarried } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useDrafts } from "../shell/drafts";

export interface Carrying {
  /** One entry of the person's own hand, by its line. */
  entered: (line: number) => void;
  /** She is reading a sentence: entries wait meanwhile. `gone` when it changed the page, so she has seen them. */
  reading: (now: boolean, gone?: boolean) => void;
  /** This line was taken back: nothing is carried on from it. */
  undone: (line: number) => void;
}

/** `ms`: how long it is quiet first; undefined while this is switched off. */
export function useCarrying(space: string, ms: number | undefined, onCarried: (what: PageCarried) => void): Carrying {
  const lines = useRef<number[]>([]), held = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const now = useRef({ ms, onCarried });
  now.current = { ms, onCarried };

  const wait = useCallback(() => {
    clearTimeout(timer.current);
    const { ms } = now.current;
    if (ms === undefined || held.current || !lines.current.length) return;
    timer.current = setTimeout(async () => {
      const mine = lines.current.splice(0);
      held.current = true;
      try {
        now.current.onCarried(await api.carryOnPage(space, mine));
      } catch (e) {
        // she reads something else just now: they go with the next. Anything else changes nothing here, the entry stands
        if (e instanceof DaemonError && e.status === 409) lines.current.unshift(...mine);
      } finally {
        held.current = false;
        wait();
      }
    }, ms);
  }, [space]);

  useEffect(() => {
    // somebody types: in the box, or in a field of the window's own
    const typed = () => lines.current.length && wait();
    window.addEventListener("keydown", typed);
    const drafts = useDrafts.subscribe(typed);
    return () => {
      window.removeEventListener("keydown", typed);
      drafts();
      clearTimeout(timer.current);
      lines.current = [];
    };
  }, [wait]);

  return useRef<Carrying>({
    entered: (line) => {
      if (now.current.ms === undefined) return;
      lines.current.push(line);
      wait();
    },
    reading: (on, gone) => {
      held.current = on;
      if (gone) lines.current = [];
      wait();
    },
    undone: (line) => {
      lines.current = lines.current.filter((n) => n !== line);
      wait();
    },
  }).current;
}
