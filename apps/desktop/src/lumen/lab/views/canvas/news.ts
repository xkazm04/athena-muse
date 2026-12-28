// What she did: it is lit until somebody saw it, and when it lies where nobody looks the view goes there once, unless a
// hand is on the ground.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Lab } from "../../../../lib/contract";
import { around } from "../../../canvas/camera";
import type { MapApi } from "../../map/LabMap";
import type { ViewProps } from "../types";
import { useWalking } from "./walk";

/** Ms something stands in the window before it was seen, and how often that is looked at. */
export const SEEN = 2000;
const LOOK = 250;
/** Ms without a hand on the ground before the view may go somewhere by itself. */
export const IDLE = 4000;
const PAD = 70;

/** What stands in a design now that did not, or not with these words. */
export function newsOf(was: Lab, now: Lab): { added: string[]; changed: string[] } {
  const rows = (lab: Lab) => new Map([...lab.areas, ...lab.points, ...lab.ideas.filter((i) => i.state === "open")].map((r) => [r.id, [r.name, "text" in r ? r.text : "", "area" in r ? r.area : ""].join("\n")]));
  const had = rows(was);
  const added: string[] = [];
  const changed: string[] = [];
  for (const [id, words] of rows(now)) {
    if (!had.has(id)) added.push(id);
    else if (had.get(id) !== words) changed.push(id);
  }
  return { added, changed };
}

/** When a hand was last on the ground: a press, a turn of the wheel or a key there. */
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
  return useCallback(() => performance.now() - last.current < IDLE || !!useWalking.getState().which || !!document.querySelector(".lm-cv[data-hand], .lm-cv textarea, .lm-lm-find"), []);
}

export interface News {
  /** What nobody saw yet. */
  unseen: Set<string>;
  /** What she did last by herself, until something else is done: for whoever hears it. */
  made: readonly string[];
}
/** `came`: told of what was added, in the order it was made, before anything is painted. */
export function useNews({ lab, picked, pointed, under, fresh }: ViewProps, map: RefObject<MapApi | null>, came: (added: readonly string[]) => void, fly: (ids: readonly string[]) => void): News {
  const [unseen, setUnseen] = useState<Set<string>>(new Set());
  const [made, setMade] = useState<readonly string[]>([]);
  const was = useRef(lab);
  const busy = useHand();
  const going = useRef(0);
  const told = useRef({ came, fly, fresh });
  told.current = { came, fly, fresh };
  useLayoutEffect(() => {
    const before = was.current;
    was.current = lab;
    if (before.rev === lab.rev || before.space_id !== lab.space_id) return;
    const { added, changed } = newsOf(before, lab);
    told.current.came(added);
    const own = lab.last?.source === "hand" && lab.last.n !== before.last?.n;
    const here = new Set([...lab.points, ...lab.areas, ...lab.ideas].map((r) => r.id));
    const news = own ? [] : [...added, ...changed];
    setUnseen((had) => new Set([...had].filter((id) => here.has(id) && !(own && changed.includes(id))).concat(news)));
    setMade(own || told.current.fresh ? [] : news);
    if (!news.length || under || busy()) return;
    // where the cards stand now is known once the map has drawn them
    going.current = requestAnimationFrame(() => {
      if (map.current && !busy()) told.current.fly(news);
    });
  }, [lab, under, busy, map]);
  useEffect(() => () => cancelAnimationFrame(going.current), []);

  // ---------- seen ----------
  const looks = unseen.size > 0 && !under;
  useEffect(() => {
    if (!looks) return;
    const stood = new Map<string, number>();
    const id = setInterval(() => {
      const api = map.current;
      if (!api || document.hidden) return;
      setUnseen((had) => {
        const left = [...had].filter((one) => {
          const n = api.sees(one) ? (stood.get(one) ?? 0) + LOOK : 0;
          stood.set(one, n);
          return n < SEEN;
        });
        return left.length === had.size ? had : new Set(left);
      });
    }, LOOK);
    return () => clearInterval(id);
  }, [looks, map]);
  // or the person did something with it
  useEffect(() => {
    const own = [picked, pointed].filter((x): x is string => !!x);
    setUnseen((had) => (own.some((id) => had.has(id)) ? new Set([...had].filter((id) => !own.includes(id))) : had));
  }, [picked, pointed]);
  return { unseen, made };
}

/** The view that holds all of it: as near as one is, and further away only when it has to be. */
export function flightTo(api: MapApi, ids: readonly string[]): { box: ReturnType<typeof around>; most: number; pad: number } | null {
  const at = api.at();
  const boxes = ids.flatMap((id) => at.boxes.get(id) ?? at.areas.get(id)?.box ?? []);
  if (!boxes.length || ids.every((id) => (!at.boxes.has(id) && !at.areas.has(id)) || api.sees(id))) return null;
  return { box: around(boxes), most: api.camera().z, pad: PAD };
}
