// This moment as a picture needs it: it moves on when that could be seen, and with every new answer. Words that count
// from now ("Read 4 minutes ago") have Home's own clock (home/now.ts).

import { useEffect, useMemo, useState } from "react";

const LOOK_MS = 30_000;
const dayOf = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** `step`: how far time goes before it is a part of a px, ms. A new day begins at once: "tomorrow" is another one then.
 *  `with_`: what is drawn, whose own moments must not lie after this one. */
export function useMoment(step: number, with_: unknown): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const look = () => {
      const at = Date.now();
      if (!document.hidden) setTick((was) => (at - was >= step || dayOf(at) !== dayOf(was) ? at : was));
    };
    const timer = setInterval(look, LOOK_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [step]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new tick and a new answer are both a new moment
  return useMemo(() => Date.now(), [tick, step, with_]);
}
