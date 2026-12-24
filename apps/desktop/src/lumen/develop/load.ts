// What the Develop stage reads, and what it keeps between one signature and the next screen.

import { useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { reasonOf } from "../../main/store";
import { worded } from "../locale/said";
import { localKey } from "../../lib/local";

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

/** A project grown in this window: how many memories its signature let go (grow leaves the project active,
 *  so the stage shows it here), and the next round's build-up once the person's words started it. Kept
 *  across a restart, so the question stays asked until it is answered. */
export interface Grown {
  dropped: number;
  buildup?: string;
}

const GROWN_KEY = "lumen.develop.grown";

function read(): Record<string, Grown> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(localKey(GROWN_KEY)) ?? "{}");
    return kept && typeof kept === "object" ? (kept as Record<string, Grown>) : {};
  } catch {
    return {};
  }
}

export const useGrown = create<{ by: Record<string, Grown> }>()(() => ({ by: read() }));

function keep(by: Record<string, Grown>): void {
  useGrown.setState({ by });
  try {
    localStorage.setItem(localKey(GROWN_KEY), JSON.stringify(by));
  } catch {
    // no storage: the question is asked while this window is open
  }
}

export const setGrown = (spaceId: string, grown: Grown): void => keep({ ...useGrown.getState().by, [spaceId]: grown });

export function forgetGrown(spaceId: string): void {
  if (!(spaceId in useGrown.getState().by)) return;
  const by = { ...useGrown.getState().by };
  delete by[spaceId];
  keep(by);
}

/** Tests start clean. */
export function resetDevelop(): void {
  keep({});
  jumped.clear();
}

/** The showcase's time jump plays once per project per session. */
export const jumped = new Set<string>();
