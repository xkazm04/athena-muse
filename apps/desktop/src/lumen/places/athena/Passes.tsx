// From one place on Athena's page to another. The page stays, and she with it, so no picture is taken of it as between two
// pages: what stood there goes where it stood, and what is there now comes while it does, all of it on one clock. She and
// the line she stands on go on by themselves.

import { type RefObject, useLayoutEffect, useRef } from "react";
import { Leaves } from "../../motion/Leaves";
import { enter, leave } from "../../motion/move";
import { tempoOf } from "../../motion/tokens";

/** All that is not her, in the order it comes in. */
const PARTS = [".lm-ath-places", ".lm-home__say", ".lm-ath-below", ".lm-ath-whole", ".lm-ath-top", ".lm-ath-day", ".lm-ath-field", ".lm-ath-over", ".lm-ath-wires"];
/** The new words begin when the old ones are half gone (seconds). */
const AFTER_THE_OLD = 0.08;
/** What points at her begins when she is nearly where it points: she takes about a second (seconds). */
const AT_HER = ".lm-ath-wires";
const NEARLY_THERE = 0.5;
/** Nothing here gives way to the side: each has its place by her, or by the river. */
const STAYS = [0, 0] as const;

/** How high the line lies: the page says it, and says another one for the next place. */
const LINE = "--lm-home-ly";

const partOf = (root: RefObject<HTMLElement>, name: string) => root.current?.querySelector<HTMLElement>(`:scope > ${name}:not([data-left])`) ?? null;

interface Props {
  root: RefObject<HTMLElement>;
  /** Names what stands there; when it changes, one goes and the next comes. */
  now: string;
  of?: readonly string[];
}
export function Passes({ root, now, of = PARTS }: Props) {
  const was = useRef(now);
  const line = useRef("");
  useLayoutEffect(() => {
    // what comes with the page is brought in by it (motion/arrive.ts)
    if (was.current === now || !root.current) return;
    was.current = now;
    const tempo = tempoOf(root.current);
    const parts = of.flatMap((name) => partOf(root, name) ?? []);
    enter(parts.filter((el) => !el.matches(AT_HER)), STAYS, { delay: AFTER_THE_OLD, tempo });
    enter(parts.filter((el) => el.matches(AT_HER)), STAYS, { delay: NEARLY_THERE, tempo });
  }, [root, now, of]);
  // asked in the last moment in which the page is the old one
  const old = (name: string) => {
    line.current = root.current?.style.getPropertyValue(LINE) ?? "";
    return partOf(root, name);
  };
  const go = (copy: HTMLElement, how: { tempo: number; seen: number }) => {
    // it goes where it stood, by the line as it lay then
    copy.style.setProperty(LINE, line.current);
    leave(copy, STAYS, how);
  };
  return of.map((name) => <Leaves key={name} now={now} of={() => old(name)} onLeft={({ copy, tempo, seen }) => copy && go(copy, { tempo, seen })} />);
}
