// The way home from the meeting. What was on their mind goes along, into the field there, for the person to send;
// and once nobody goes on with a meeting, nothing that was said in it stays in this window (kept.ts).

import { writeAsk } from "../shell/state";
import { closeLeft } from "./kept";

/** So long the home is given to put up its field. */
const HOME_MS = 4000;
const LOOK_MS = 60;

/** Puts words into the field at home, once it is there. */
export function handOver(words: string): void {
  if (!words) return;
  const until = performance.now() + HOME_MS;
  const look = () => {
    if (document.querySelector("[data-lm-dock] input")) return writeAsk(words);
    if (performance.now() < until) setTimeout(look, LOOK_MS);
  };
  setTimeout(look, LOOK_MS);
}

/** They are at home, after the plain pages or without them: the meeting they left is over, and their words are here. */
export const comeHome = (): void => handOver(closeLeft());
