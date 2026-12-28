// What she did: it is lit until somebody saw it, and when it lies where nobody looks the view goes there once, unless a hand
// is on the map.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Lab } from "../../../lib/contract";
import { useWalking } from "./walk";

/** Ms something stands in the window before it was seen, and how often that is looked at. */
export const SEEN = 2000;
const LOOK = 250;
/** Ms without a hand on the map before the view may go somewhere by itself. */
export const IDLE = 4000;

/** What stands in a design now that did not, or not with these words. */
export function newsOf(was: Lab, now: Lab): string[] {
  const rows = (lab: Lab) => new Map([...lab.areas, ...lab.points, ...lab.ideas.filter((i) => i.state === "open")].map((r) => [r.id, [r.name, "text" in r ? r.text : "", "area" in r ? r.area : ""].join("\n")]));
  const had = rows(was);
  return [...rows(now)].filter(([id, words]) => had.get(id) !== words).map(([id]) => id);
}

/** When a hand was last on the map: a press, a turn of the wheel or a key there. */
function useHand(): () => boolean {
  const last = useRef(-Infinity);
  useEffect(() => {
    const on = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".lm-cv")) last.current = performance.now();
    };
    const all = ["pointerdown", "pointerup", "wheel", "keydown"] as const;
    for (const k of all) window.addEventListener(k, on, { capture: true, passive: true });
    return () => {
      for (const k of all) window.removeEventListener(k, on, true);
    };
  }, []);
  return useCallback(() => performance.now() - last.current < IDLE || !!useWalking.getState().which || !!document.querySelector(".lm-cv[data-hand], .lm-cv textarea"), []);
}

interface Asked {
  lab: Lab;
  /** A page lies over the map. */
  under: boolean;
  /** The person did something to it: it is no news to them. */
  meant: string | null;
  sees: (id: string) => boolean;
  /** It came or has other words. `go`: nobody has a hand on the map, and it may be gone to. `taken`: they took her at her word. */
  came: (ids: readonly string[], go: boolean, taken: boolean) => void;
}
export interface News {
  /** What nobody saw yet. */
  unseen: ReadonlySet<string>;
  /** What she did last by herself, until something else is done: for whoever hears it. */
  made: readonly string[];
}
export function useNews({ lab, under, meant, sees, came }: Asked): News {
  const [unseen, setUnseen] = useState<ReadonlySet<string>>(new Set());
  const [made, setMade] = useState<readonly string[]>([]);
  const was = useRef(lab);
  const busy = useHand();
  const told = useRef({ came, sees });
  told.current = { came, sees };
  useEffect(() => {
    const before = was.current;
    was.current = lab;
    if (before.rev === lab.rev || before.space_id !== lab.space_id) return;
    const step = lab.last && lab.last.n !== before.last?.n ? lab.last.source : null;
    const ids = newsOf(before, lab);
    const own = step === "hand" || step === "undo";
    const here = new Set([...lab.points, ...lab.areas, ...lab.ideas].map((r) => r.id));
    setUnseen((had) => new Set([...had].filter((id) => here.has(id)).concat(own ? [] : ids)));
    setMade(step === "page" || step === "draft" ? ids : []);
    if (ids.length && !own) told.current.came(ids, !under && (step === "answer" || !busy()), step === "answer");
  }, [lab, under, busy]);

  const looks = unseen.size > 0 && !under;
  useEffect(() => {
    if (!looks) return;
    const stood = new Map<string, number>();
    const id = setInterval(() => {
      if (document.hidden) return;
      setUnseen((had) => {
        const left = [...had].filter((one) => {
          const n = told.current.sees(one) ? (stood.get(one) ?? 0) + LOOK : 0;
          stood.set(one, n);
          return n < SEEN;
        });
        return left.length === had.size ? had : new Set(left);
      });
    }, LOOK);
    return () => clearInterval(id);
  }, [looks]);
  useEffect(() => {
    if (meant) setUnseen((had) => (had.has(meant) ? new Set([...had].filter((id) => id !== meant)) : had));
  }, [meant]);
  return { unseen, made };
}
