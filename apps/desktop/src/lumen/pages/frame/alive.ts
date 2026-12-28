// Whether a page still answers. WebView2 tells a program when the main page hangs, not when a frame does, so the page
// says it lives every half second (bridge.js) and here it is noticed when it does not. The window lives on: a page has an
// address, and so a process, of its own.

/** How often the window looks. */
const LOOK_MS = 250;
/** Silent for so long, a page hangs. Noticed within 3 s with the half second between two signs. */
export const SILENT_MS = 1750;

export interface Pulse {
  beat: () => void;
  end: () => void;
}

/** Calls `onSilent` once. Time in which this window itself did not run, or was hidden, does not count. */
export function pulse(onSilent: () => void): Pulse {
  let silent = 0, last = performance.now();
  const on = setInterval(() => {
    const now = performance.now(), gone = now - last;
    last = now;
    if (document.visibilityState === "hidden" || gone > LOOK_MS * 4) {
      silent = 0;
      return;
    }
    silent += gone;
    if (silent < SILENT_MS) return;
    clearInterval(on);
    onSilent();
  }, LOOK_MS);
  return {
    beat: () => {
      silent = 0;
    },
    end: () => clearInterval(on),
  };
}

/** A page that hung once is opened anew; the second time the version before it is shown. After so long without, it counts
 *  as the first time again. */
const FORGET_MS = 10 * 60_000;
const hung = new Map<string, number>();

/** Notes that this version hung; true when it is the second time. */
export function hangs(which: string, now = Date.now()): boolean {
  const before = hung.get(which);
  if (before !== undefined && now - before < FORGET_MS) {
    hung.delete(which);
    return true;
  }
  hung.set(which, now);
  return false;
}
