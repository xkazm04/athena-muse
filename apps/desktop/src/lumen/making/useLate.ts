// Something takes longer than it does as a rule (ADR 0192): then the page says so, and that one can stop it.

import { useEffect, useState } from "react";
import type { MakingDoing } from "../../lib/contract";

/** In ms, measured on the plan: a round of four took 53 s, a second picture 27 to 45 s. */
const USUAL: Record<MakingDoing["what"], number> = { talk: 15_000, pictures: 100_000, lids: 75_000 };

export function useLate(doing: MakingDoing | undefined): boolean {
  const at = doing ? Date.parse(doing.since) + USUAL[doing.what] : NaN;
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (Number.isNaN(at)) return;
    const timer = setTimeout(() => setLate(true), Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [at]);
  return late;
}
