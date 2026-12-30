// What this window changed itself comes back to it as a `usage` event, like a change made anywhere else. The answer to the
// change said it all, so nothing is read again for that one. The window's store (main/store.ts) and Settings
// (settings/events.ts) hear the same event: whoever asks first counts it, and both get the same answer.

import type { AppEvent } from "../../lib/contract";

/** So long a change of this window's own may take to come back as an event, once it is answered. */
const ECHO_MS = 2000;

/** One own change; it is waited for no more after `until`. */
export interface Echo {
  until: number;
}
/** The own changes whose event has not come yet. */
let echoes: Echo[] = [];
let known = new WeakMap<object, boolean>();

/** A change is sent. */
export function expectEcho(): Echo {
  const echo = { until: Infinity };
  echoes.push(echo);
  return echo;
}
/** It is answered: its event is here, or comes now. */
export const echoAnswered = (echo: Echo): void => void (echo.until = Date.now() + ECHO_MS);
/** It was refused: no event will come of it. */
export const noEcho = (echo: Echo): void => void (echoes = echoes.filter((x) => x !== echo));

/** The events were interrupted: none of what is waited for has to come. */
export function forgetEchoes(): void {
  echoes = [];
  known = new WeakMap();
}

/** Whether this `usage` event is the echo of a change made here. One made elsewhere has an event of its own, and one with
 *  a notice tells of something that happened. */
export function isEcho(e: AppEvent): boolean {
  if (e.type !== "usage" || e.notice) return false;
  let is = known.get(e);
  if (is === undefined) {
    echoes = echoes.filter((x) => Date.now() < x.until);
    is = echoes.shift() !== undefined;
    known.set(e, is);
  }
  return is;
}
