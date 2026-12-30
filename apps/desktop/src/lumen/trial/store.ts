// How the free trial stands, for every place that shows it: read when one does, again when the daemon says that it moved,
// and asked of our service again when the person comes back from the page of a monthly plan, so that nobody has to tell the
// app that they paid.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { TrialView } from "../../lib/contract";
import { held, useHeld } from "../../lib/held";
import { openExternal } from "../../lib/windows";
import { useMain } from "../../main/store";

const MINUTE_MS = 60_000;

const trial = held<TrialView>({
  read: () => api.trial(),
  changes: (moved) => useMain.subscribe((s, was) => s.trialRev !== was.trialRev && moved()),
  good: MINUTE_MS,
});

/** The trial while it is shown; null until it was read, and where there is none to show. */
export function useTrial(): TrialView | null {
  const { value } = useHeld(trial);
  return value?.offered ? value : null;
}
export const trialNow = (): TrialView | null => trial.state.getState().value;

/** The answer of a write is how it stands now. */
export async function writes(call: Promise<TrialView>): Promise<TrialView> {
  const now = await call;
  trial.put(now);
  return now;
}

export const lookAgain = (): Promise<TrialView> => writes(api.refreshTrial());

/** Opens the page for an invitation in the browser and waits for it. */
export async function askForIt(): Promise<TrialView> {
  const now = await writes(api.askTrial());
  if (now.asking) await openExternal(now.asking.url);
  return now;
}

/** So often it is looked whether the browser came back with an invitation: the daemon says so too, unless the time ran out. */
const WAITING_MS = 2000;
/** Follows an invitation that is being taken in the browser. Answers how to stop. */
export function followAsking(): () => void {
  const beat = setInterval(() => void trial.refresh(), WAITING_MS);
  return () => clearInterval(beat);
}

// ---------- the page of a monthly plan ----------

/** While that page may be open: it is looked now and then, and at once when the window is back. */
const LOOKS_MS = 15_000;
const LOOKS_FOR_MS = 20 * MINUTE_MS;
export const usePlanPage = create<{ out: boolean }>()(() => ({ out: false }));
let stop: (() => void) | null = null;

/** Whether she can think on it again. */
const goesOn = (now: TrialView): boolean => now.state === "active" && (now.left_usd ?? 0) > 0;

export async function openPlan(): Promise<void> {
  const { url } = await api.trialPlan();
  await openExternal(url);
  stop?.();
  usePlanPage.setState({ out: true });
  const till = Date.now() + LOOKS_FOR_MS;
  const look = () => {
    if (document.hidden) return;
    if (Date.now() > till) return stop?.();
    // a look that fails is one of many
    void lookAgain().then((now) => (goesOn(now) ? stop?.() : undefined), () => undefined);
  };
  const beat = setInterval(look, LOOKS_MS);
  window.addEventListener("focus", look);
  document.addEventListener("visibilitychange", look);
  stop = () => {
    clearInterval(beat);
    window.removeEventListener("focus", look);
    document.removeEventListener("visibilitychange", look);
    stop = null;
    usePlanPage.setState({ out: false });
  };
}

/** For tests: as at the start of the window. */
export function resetTrial(): void {
  stop?.();
  trial.reset();
}
