// Where an update of Athena herself stands (ADR 0212), as this window reads it: once for the bar, Settings and the line
// that shows while her service is away, and again whenever the window's event stream says that it moved.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { RenewalBody, RenewalView } from "../../lib/contract";
import { DaemonError, isNoRoute } from "../../lib/daemon";
import { localKey } from "../../lib/local";
import { createMirror } from "../../lib/mirror";
import { useMain } from "../../main/store";
import { reasonOf, type Read } from "../settings/reads";

const TOLD_KEY = "athena.lumen.renewal.told";

export interface Renewal extends Omit<Read<RenewalView>, "state"> {
  /** `none`: this version of the daemon does not know of it, so nothing is offered. */
  state: Read<RenewalView>["state"] | "none";
  /** She said that it moved while she waited to start again, and was gone before she could say how: she is starting again. */
  leaving: boolean;
  /** The start (`since`) of the version this window has told of. */
  told: string | null;
}

function readTold(): string | null {
  try {
    return window.localStorage.getItem(localKey(TOLD_KEY));
  } catch {
    return null;
  }
}

const none = (): Renewal => ({ state: "idle", value: null, problem: "", leaving: false, told: readTold() });
export const useRenewal = create<Renewal>()(none);

/** The number of the last word that it moved which an answer took in. */
let heard = 0;
let asked = 0;

const show = (value: RenewalView | null) => useRenewal.setState({ state: "ready", value, problem: "", leaving: false });

const mirror = createMirror<RenewalView>({
  read: () => {
    asked = useMain.getState().renewalRev;
    return api.renewal();
  },
  apply: (value) => {
    heard = asked;
    show(value ?? null);
  },
  onFail: (e) => {
    if (api.isNotBuilt(e) || isNoRoute(e)) return useRenewal.setState({ state: "none", value: null, problem: "", leaving: false });
    const { value, leaving } = useRenewal.getState();
    const gone = e instanceof DaemonError && e.status === 0;
    useRenewal.setState({ state: "error", problem: reasonOf(e), leaving: leaving || (gone && value?.state === "waiting" && asked !== heard) });
  },
  now: () => Date.now(),
  rereadMinMs: 5000,
  // Local-only and the settings of it change it too, and move with the updates' number
  follow: () => (moved) => useMain.subscribe((s, was) => (s.renewalRev !== was.renewalRev || s.updatesRev !== was.updatesRev) && moved()),
});

/** Holds the reading for as long as something shows it. */
export const followRenewal = (): (() => void) => mirror.hold();
export const readRenewal = (): Promise<void> => mirror.refresh();

/** What the person says about it. A refusal is the caller's to show; what stands is read again then. */
export async function sayRenewal(body: RenewalBody): Promise<void> {
  try {
    show(await api.changeRenewal(body));
  } finally {
    void readRenewal();
  }
}

/** Whether she ended to start again as another version, as far as this window knows. */
export const isRenewing = (r: Renewal): boolean => r.value?.state === "switching" || r.leaving;

/** The line about the version that began at `since` was seen: it does not come again. */
export function tellNoMore(since: string): void {
  useRenewal.setState({ told: since });
  try {
    window.localStorage.setItem(localKey(TOLD_KEY), since);
  } catch {
    // put away until the window closes
  }
}

export function resetRenewal(): void {
  mirror.reset();
  heard = 0;
  asked = 0;
  useRenewal.setState(none());
}
