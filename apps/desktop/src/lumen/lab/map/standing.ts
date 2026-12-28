// The places of a design while the window is open: what `stand` makes of them, told when the map has come to rest.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Arrangement, Look, Signs } from "./look";
import type { Sizes } from "./measure";
import type { Spots } from "./place";
import type { Scene } from "./scene";
import { sameSettled, stand, type Settled } from "./stand";

interface Asks {
  scene: Scene;
  sizes: Sizes;
  look: Look;
  spots: Spots;
  not: ReadonlySet<string>;
  was: Settled | null;
  keep: (to: Settled) => void;
  onSettled: ((settled: Settled) => void) | undefined;
}

/** What had settled, as the page gives it or as the map keeps it itself. */
export function useSettled(settled: Settled | null | undefined): [Settled | null, (to: Settled) => void] {
  const [own, setOwn] = useState<Settled | null>(null);
  return [settled === undefined ? own : settled, setOwn];
}
/** What is only shown and not in the design yet. */
export const shownOnly = (ghosts: ReadonlyMap<string, NonNullable<Signs["ghost"]>> | undefined): ReadonlySet<string> => new Set([...(ghosts ?? [])].flatMap(([id, is]) => (is === "new" ? [id] : [])));

export function useStanding({ scene, sizes, look, spots, not, was, keep, onSettled }: Asks): Arrangement {
  const now = useMemo(() => stand(was, scene, sizes, look, spots, not), [was, scene, sizes, look, spots, not]);
  const tell = useRef(onSettled);
  tell.current = onSettled;
  useEffect(() => {
    if (sameSettled(was, now.settled)) return;
    // a moment later: what the page puts somewhere as a design arrives comes first (`MapApi.put`)
    const id = setTimeout(() => {
      keep(now.settled);
      tell.current?.(now.settled);
    });
    return () => clearTimeout(id);
  }, [was, now, keep]);
  return now.at;
}
