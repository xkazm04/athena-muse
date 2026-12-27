// One question gives way to the next (the setup, a build-up): the answered card goes up and the new one rises
// into its place; one step back goes the other way round. The new card's own rise is its sheet's.

import { useState } from "react";
import { Leaves } from "./Leaves";
import { leave } from "./move";

/** How far an answered card goes on its way out (px). */
const FAR = 8;

/** Which way the last change of `at` led: a card's place in its row. */
export function useWay(at: number): "back" | undefined {
  const [last, set] = useState<{ at: number; way: "back" | undefined }>({ at, way: undefined });
  if (last.at === at) return last.way;
  const way = at < last.at ? "back" : undefined;
  set({ at, way });
  return way;
}

/** Beside the card, in what stays. `now` names the card that stands there. */
export function CardLeaves({ now, way, of }: { now: string; way: "back" | undefined; of: () => HTMLElement | null }) {
  return <Leaves now={now} of={of} onLeft={({ copy, tempo, seen }) => copy && leave(copy, [0, way ? FAR : -FAR], { tempo, seen })} />;
}

/** Words that change in their place: the old ones fade where they stood. */
export function WordsLeave({ now, of }: { now: string; of: () => HTMLElement | null }) {
  return <Leaves now={now} of={of} onLeft={({ copy, tempo, seen }) => copy && leave(copy, [0, 0], { tempo, seen })} />;
}
