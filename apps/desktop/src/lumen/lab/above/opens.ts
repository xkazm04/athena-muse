// Something new opens the view from above by itself: once, and never under somebody who is writing or being led.

import { useEffect, useRef } from "react";
import type { Lab } from "../../../lib/contract";
import { useLeading } from "../mind/leading";
import { show } from "../views/Switch";
import type { ViewName } from "../views/types";
import { impactOf } from "./impact";

/** What her offer brings, by id and by name: she writes an offer anew with each thing said, and gives new ids then. */
function bringsOf(lab: Lab): string[] {
  const got = impactOf(lab);
  return got ? [lab.offer!.id, ...got.added.flatMap((a) => [a.id, a.name])] : [];
}
const writes = (): boolean => {
  const on = document.activeElement;
  return (on instanceof HTMLTextAreaElement || on instanceof HTMLInputElement) && !!on.value.trim();
};

/** What something new would touch is shown where all of it is in sight. While she leads it waits for the end of that way; what one
 *  has seen, or was writing over, is a press away in the lab's line and takes no view from anybody. */
export function useOpening(lab: Lab, view: ViewName): void {
  const walks = useLeading((s) => s.walks);
  const seen = useRef<Set<string> | null>(null);
  seen.current ??= new Set(bringsOf(lab));
  useEffect(() => {
    const brings = bringsOf(lab);
    if (!brings.length || walks) return;
    const known = brings.some((b) => seen.current!.has(b));
    for (const b of brings) seen.current!.add(b);
    if (!known && view === "canvas" && !writes()) show("above");
  }, [lab, view, walks]);
}
