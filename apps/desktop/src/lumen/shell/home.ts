// What Home reads, for all who show some of it beside Home itself: her corner says how much waits, Monitoring what runs
// now. They take turns, on the same page and from one page to the next, and it is followed once for all of them: it is
// not let go, and read anew, between one and the other.

import { followHome } from "../home/store";

let holders = 0;
let stop: (() => void) | undefined;

/** Follows it until it is let go. */
export function holdHome(): () => void {
  holders += 1;
  stop ??= followHome();
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    holders -= 1;
    // whoever takes over does so in the same moment
    queueMicrotask(() => {
      if (holders) return;
      stop?.();
      stop = undefined;
    });
  };
}
