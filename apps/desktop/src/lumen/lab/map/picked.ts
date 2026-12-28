// What is picked on the map: a set the map keeps and its owner hears of.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Scene } from "./scene";

const NONE: ReadonlySet<string> = new Set();
const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id));

export function usePicked(given: readonly string[] | undefined, scene: Scene, onPicked: ((ids: readonly string[]) => void) | undefined): [ReadonlySet<string>, (ids: Iterable<string>) => void] {
  const [own, setOwn] = useState<ReadonlySet<string>>(() => (given?.length ? new Set(given) : NONE));
  const heard = useRef(onPicked);
  heard.current = onPicked;
  const key = given?.join(" ");
  const first = useRef(true);
  useEffect(() => {
    if (!first.current && key !== undefined) setOwn(key ? new Set(key.split(" ")) : NONE);
    first.current = false;
  }, [key]);
  // what was taken out of the design is not picked any more
  const now = useMemo(() => ([...own].every((id) => scene.things.has(id)) ? own : new Set([...own].filter((id) => scene.things.has(id)))), [own, scene]);
  const live = useRef(now);
  live.current = now;
  const pick = useCallback((ids: Iterable<string>) => {
    const to = new Set(ids);
    if (same(to, live.current)) return;
    live.current = to;
    setOwn(to);
    heard.current?.([...to]);
  }, []);
  return [now, pick];
}
