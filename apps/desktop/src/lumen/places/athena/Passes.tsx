// From one place on Athena's page to another. The page stays, so no picture is taken of it as between two
// pages: what stood there goes where it stood, and what is there now comes while it does, all of it on one clock.

import { type RefObject, useLayoutEffect, useRef } from "react";
import { Leaves } from "../../motion/Leaves";
import { enter, leave } from "../../motion/move";
import { tempoOf } from "../../motion/tokens";

/** What stands on the page, in the order it comes in. */
const PARTS = [".lm-ath-scenes", ".lm-ath-below", ".lm-ath-whole"];
/** The new words begin when the old ones are half gone (seconds). */
const AFTER_THE_OLD = 0.08;
/** Nothing here gives way to the side: each has the page for itself. */
const STAYS = [0, 0] as const;

const partOf = (root: RefObject<HTMLElement>, name: string) => root.current?.querySelector<HTMLElement>(`:scope > ${name}:not([data-left])`) ?? null;

interface Props {
  root: RefObject<HTMLElement>;
  /** Names what stands there; when it changes, one goes and the next comes. */
  now: string;
}
export function Passes({ root, now }: Props) {
  const was = useRef(now);
  useLayoutEffect(() => {
    // what comes with the page is brought in by it (motion/arrive.ts)
    if (was.current === now || !root.current) return;
    was.current = now;
    const tempo = tempoOf(root.current);
    enter(PARTS.flatMap((name) => partOf(root, name) ?? []), STAYS, { delay: AFTER_THE_OLD, tempo });
  }, [root, now]);
  return PARTS.map((name) => <Leaves key={name} now={now} of={() => partOf(root, name)} onLeft={({ copy, tempo, seen }) => copy && leave(copy, STAYS, { tempo, seen })} />);
}
