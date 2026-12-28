// Whether a project has a page of its own, and the page as it stands. While one is shown it has the window's stage for
// itself: the shell draws no head over it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import * as api from "../../lib/api";
import type { PageView } from "../../lib/contract";
import { useAppEvents } from "../../ui";

export const usePaged = create<{ on: number }>()(() => ({ on: 0 }));

export function usePageHere(): void {
  useLayoutEffect(() => {
    usePaged.setState((s) => ({ on: s.on + 1 }));
    return () => usePaged.setState((s) => ({ on: s.on - 1 }));
  }, []);
}

/** The projects that had one when they were last read: such a project waits for its page instead of showing its report first. */
const had = new Set<string>();

export interface PageHere {
  /** null: it has none, or the service could not say. */
  view: PageView | null;
  waits: boolean;
  put: (view: PageView) => void;
  /** Goes up each time something outside the page has put records into the project, once it is done with it. */
  beat: number;
}

/** The project's page, read when it is opened and again whenever something was put into it. */
export function usePageOf(space: string): PageHere {
  const [now, setNow] = useState<{ space: string; view: PageView | null } | null>(null);
  const [beat, setBeat] = useState(0);
  const put = useCallback((view: PageView) => setNow({ space: view.space_id, view }), []);
  const asked = useRef(0);
  const read = useCallback(async () => {
    const mine = ++asked.current;
    let view: PageView | null = null;
    try {
      const got = space ? await api.spacePage(space) : null;
      if (got && got.state !== "none") view = got;
    } catch {
      // what is there already stays; without anything the project shows its report
      if (had.has(space) && mine === asked.current) return setNow((old) => (old?.space === space ? old : { space, view: null }));
    }
    if (mine !== asked.current) return;
    if (view) had.add(space);
    else had.delete(space);
    setNow({ space, view });
  }, [space]);
  useEffect(() => void read(), [read]);
  useAppEvents((e) => {
    if (e.type !== "resync" && !((e.type === "page_changed" || e.type === "fill_changed") && e.space_id === space)) return;
    const put = e.type === "fill_changed" && e.fill_state !== "running";
    void read().then(() => put && setBeat((n) => n + 1)); // another version opens by itself
  }, !!space);
  const here = now?.space === space ? now : null;
  return { view: here?.view ?? null, waits: !here && had.has(space), put, beat };
}
