// The first run (ADR 0113): with no engine Athena can use and no skip, the app opens the first meeting at `#meet`.
// Skipping it is a per-device convenience, kept in the webview's storage as before.

import { localKey } from "../lib/local";
import type { EngineStatus } from "../lib/contract";
import { brokenOff } from "../lumen/meeting/kept";
import { STORE_KEY } from "../lumen/setup/walk";
import type { Route } from "./route";

export const SKIP_KEY = "athena.firstRun.skipped";

/** The person chose to go on without an engine. Storage may be blocked. */
export function readSkipped(): boolean {
  try {
    return localStorage.getItem(localKey(SKIP_KEY)) === "1";
  } catch {
    return false;
  }
}

export function markSkipped(): void {
  try {
    localStorage.setItem(localKey(SKIP_KEY), "1");
  } catch {
    // without storage it simply opens again next time
  }
}

/** The setup's engine step was signed on this computer. */
function engineSetUp(): boolean {
  try {
    const raw = localStorage.getItem(localKey(STORE_KEY));
    const walk = raw ? (JSON.parse(raw) as { done?: { engine?: boolean } }) : null;
    return !!walk?.done?.engine;
  } catch {
    return false;
  }
}

/**
 * Opens the first run when Athena has no engine she can run (or runs on Meta's or the scripted engine with no
 * key, as the first run always did) and the person has neither skipped it nor set an engine up here.
 */
export function needsSetup(engine: EngineStatus): boolean {
  const noEngine = !!engine.blocked || (engine.key === "absent" && (engine.engine === "muse" || engine.engine === "scripted"));
  return noEngine && !readSkipped() && !engineSetUp();
}

/**
 * The app opens with the meeting: until there is an engine, wherever the window was, except for whoever chose the
 * plain pages; and when a meeting was broken off in the middle, unless the window opens on a page of its own.
 */
export function opensMeeting(engine: EngineStatus, { view }: Route): boolean {
  if (needsSetup(engine)) return view !== "setup";
  return view === "home" && brokenOff();
}
