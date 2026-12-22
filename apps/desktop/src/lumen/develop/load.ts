// What the Develop stage reads, and what it keeps between one signature and the next screen.

import { useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import type { DevelopAnswer } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { worded } from "../locale/said";

/** One read: under way, answered, or refused in the daemon's own words. */
export type Load<T> = { state: "reading" } | { state: "ready"; data: T } | { state: "problem"; reason: string };

/** Reads `fetch` while `on`, again on `reload()`; an older answer never lands over a newer one. The answer
 *  is in the reader's words: every field the daemon sent a code beside is worded (`locale/said.ts`). */
export function useLoad<T>(fetch: () => Promise<T>, key: string, on: boolean, fallback: string): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ state: "reading" });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setLoad((l) => (l.state === "ready" ? l : { state: "reading" }));
    fetch().then(
      (data) => live && setLoad({ state: "ready", data }),
      (e: unknown) => live && setLoad({ state: "problem", reason: reasonOf(e, fallback) }),
    );
    return () => {
      live = false;
    };
    // `fetch` is a fresh closure each render; the key names what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  const shown = useMemo<Load<T>>(() => (load.state === "ready" ? { state: "ready", data: worded(load.data) } : load), [load]);
  return [shown, reload];
}

/** What the next build-up of a project grown again came to: started, planned (501), or refused. */
export type GrowNext =
  | { state: "starting" }
  | { state: "started"; id: string }
  | { state: "planned"; reason: string }
  | { state: "problem"; reason: string };

/** A signature this window made, per project: grow leaves the project active, so the stage shows it here. */
export interface Signed {
  answer: DevelopAnswer;
  next?: GrowNext;
}

export const useSigned = create<{ by: Record<string, Signed> }>()(() => ({ by: {} }));

export function setSigned(spaceId: string, signed: Signed): void {
  useSigned.setState((s) => ({ by: { ...s.by, [spaceId]: signed } }));
}

export function forgetSigned(spaceId: string): void {
  useSigned.setState((s) => {
    const by = { ...s.by };
    delete by[spaceId];
    return { by };
  });
}

/** Tests start clean. */
export function resetDevelop(): void {
  useSigned.setState({ by: {} });
  jumped.clear();
}

/** The showcase's time jump plays once per project per session. */
export const jumped = new Set<string>();
