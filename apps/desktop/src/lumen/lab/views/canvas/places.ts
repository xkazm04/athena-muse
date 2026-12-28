// Where things stand on a design's canvas, for the look that is worn, and the steps one takes there (../../ground.ts).

import { useCallback, useLayoutEffect, useMemo } from "react";
import type { Lab } from "../../../../lib/contract";
import { canAhead, move, tidyUp, useGround, wearGround } from "../../ground";
import type { Steps } from "../../map/Over";
import type { Spots } from "../../map/place";
import type { Settled } from "../../map/stand";

export interface Places {
  /** The daemon has said where things stand: nothing is drawn before. */
  ready: boolean;
  spots: Spots;
  settled: Settled | null;
  /** The person moved something: a step. */
  place: (moved: Spots) => void;
  steps: Steps;
}

export function usePlaces(lab: Lab, look: string, onUndo: () => void, onRedo: () => void): Places {
  const { ready, spots, rest, back, ahead } = useGround();
  useLayoutEffect(() => wearGround(look), [look]);
  const [after, rounds] = [lab.last?.n ?? 0, lab.rounds];
  const place = useCallback((moved: Spots) => move(moved, after), [after]);
  const steps = useMemo<Steps>(
    () => ({ tidy: () => tidyUp(after), undo: back !== null || after ? onUndo : null, redo: ahead !== null && canAhead(useGround.getState(), rounds) ? onRedo : null }),
    [after, back, ahead, rounds, onUndo, onRedo],
  );
  return { ready, spots, settled: rest[look] ?? null, place, steps };
}
