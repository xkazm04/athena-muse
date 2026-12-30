// The reads and writes every Settings item shares. A read keeps the daemon's last answer and why a later
// read failed, so an item says "could not be read" (nothing shown yet) apart from "may be out of date"
// (shown, then a read failed). A write keeps the daemon's refusal beside the control that made it, in the
// daemon's words, until the next try of that control.

import { useCallback, useState } from "react";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import { DaemonError } from "../../lib/daemon";
import { alike } from "../../lib/kept";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import type { PanelState } from "../shell/types";

/** A refusal in the daemon's words; its own fallback when it gave none (a dead daemon, a network error). */
export function reasonOf(e: unknown, fallback = t("settings.problem.unknown")): string {
  return refusal(e, fallback);
}

export interface Read<T> {
  /** idle: never asked; loading: asked, no answer yet; ready: answered; error: the last read failed. */
  state: "idle" | "loading" | "ready" | "error";
  value: T | null;
  problem: string;
}

export interface ReadStore<T> extends Read<T> {
  load: () => Promise<void>;
  /** An answer that came another way (a write's answer, an event's payload). */
  put: (value: T) => void;
  reset: () => void;
}

/** One read of the daemon, shared by whatever shows it; a second load while one is out waits for it. */
export function createRead<T>(fetch: () => Promise<T>): UseBoundStore<StoreApi<ReadStore<T>>> {
  let out: Promise<void> | null = null;
  let puts = 0;
  return create<ReadStore<T>>()((set, get) => {
    /** The same answer once more is no news, nor is what it says as before beside a change (lib/kept.ts): who shows only
     *  that is not drawn again. */
    const news = (answer: T | null) => {
      const was = get();
      const value = alike(was.value, answer);
      if (was.state !== "ready" || was.problem || was.value !== value) set({ state: "ready", value, problem: "" });
    };
    return {
      state: "idle",
      value: null,
      problem: "",
      load: () => {
        if (out) return out;
        if (get().value === null) set({ state: "loading" });
        const at = puts;
        out = (async () => {
          try {
            const value = (await fetch()) ?? null;
            if (at === puts) news(value); // what came another way meanwhile is newer than this answer
          } catch (e) {
            set({ state: "error", problem: reasonOf(e) });
          } finally {
            out = null;
          }
        })();
        return out;
      },
      put: (value) => {
        puts += 1;
        news(value);
      },
      reset: () => {
        out = null;
        puts += 1;
        set({ state: "idle", value: null, problem: "" });
      },
    };
  });
}

/** A read as a panel's state: nothing yet, refused with nothing shown, shown but a later read failed, or shown. */
export function panelState(r: Read<unknown>, empty = false): PanelState {
  if (r.value === null) return r.state === "error" ? "error" : "loading";
  if (r.state === "error") return "partial";
  return empty ? "empty" : "ready";
}

/** The writes of one item: which control is waiting on the daemon, and each refusal by the control that made it. */
export function useWrites() {
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<Record<string, string>>({});
  /** The daemon's error code beside each refusal (`switch_held`, ...), for a control that offers a way on. */
  const [codes, setCodes] = useState<Record<string, string>>({});
  const run = useCallback(async <R>(key: string, write: () => Promise<R>, onRefused?: () => void): Promise<R | undefined> => {
    setRefused((r) => {
      if (!(key in r)) return r;
      const next = { ...r };
      delete next[key];
      return next;
    });
    setBusy(key);
    try {
      return await write();
    } catch (e) {
      setRefused((r) => ({ ...r, [key]: reasonOf(e) }));
      setCodes((c) => ({ ...c, [key]: e instanceof DaemonError ? String(e.error) : "" }));
      onRefused?.();
      return undefined;
    } finally {
      setBusy((b) => (b === key ? null : b));
    }
  }, []);
  const clear = useCallback((key: string) => setRefused((r) => (key in r ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== key)) : r)), []);
  return { busy, refused, codes, run, clear };
}

export type Writes = ReturnType<typeof useWrites>;
