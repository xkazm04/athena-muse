// What she is doing, in one of five words (ADR 0116). It is decided in one place, and everything that shows her
// reads it: how she moves, the word beside her, the light on her ring and on her line.

import { useEffect, useState, useSyncExternalStore } from "react";
import { getLink, onLink } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { useComing, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { useHear } from "../voice/hold";
import { useReading } from "../voice/readout";

export type Doing = "resting" | "listening" | "working" | "speaking" | "stuck";

export interface Signs {
  /** The person holds to talk, or what they said is being written down. */
  hears: boolean;
  /** Her words are read aloud, or they are coming onto the page. */
  speaks: boolean;
  /** A turn of hers runs, here or in another project. */
  works: boolean;
  /** Her background service is away, or her engine cannot run. */
  lost: boolean;
}

/** Whoever speaks to her is heard first. What stops her counts before anything she only began. */
export function doingOf({ hears, speaks, works, lost }: Signs): Doing {
  if (hears) return "listening";
  if (lost) return "stuck";
  if (speaks) return "speaking";
  return works ? "working" : "resting";
}

/** So long something has to go on before she is seen doing it: what is over at once would only flicker. */
const BEGINS_MS: Record<Doing, number> = { listening: 0, speaking: 0, working: 180, stuck: 0, resting: 260 };

/** What she is doing right now. */
export function useDoing(): Doing {
  const hears = useHear((s) => s.phase === "opening" || s.phase === "listening" || s.phase === "hearing");
  const reads = useReading((s) => s.phase === "reading");
  const says = useVoice((s) => s.speaking && s.full !== "");
  const starts = useVoice((s) => s.speaking);
  const runs = useTurn((s) => s.running);
  const comes = useComing((s) => Object.keys(s.turns).length > 0);
  const blocked = useMain((s) => !!s.engine?.blocked);
  const link = useSyncExternalStore(onLink, getLink);
  const next = doingOf({ hears, speaks: reads || says, works: starts || runs || comes, lost: blocked || !!link?.problem });
  const [now, setNow] = useState(next);
  useEffect(() => {
    if (next === now) return;
    const wait = BEGINS_MS[next];
    if (!wait) return setNow(next);
    const soon = setTimeout(() => setNow(next), wait);
    return () => clearTimeout(soon);
  }, [next, now]);
  return now;
}
