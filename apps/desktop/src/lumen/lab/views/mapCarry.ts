// Carrying a decision over the map with the pointer: to another area, under a group's name, or onto the one it rests
// on. While it is carried, words at the pointer say what letting go would do. Also moves the window over a map that
// is looked at from near.

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { Lab } from "../../../lib/contract";
import { dropOf, type Dropped } from "./mapHand";
import type { P, Plan } from "./mapPlan";
import type { Near } from "./mapNear";

/** Px a press may move and still be a press. */
const TUG = 5;

export interface Carried {
  id: string;
  dropped: Dropped;
}

interface Press {
  /** The decision under it, or null on the ground. */
  id: string | null;
  from: P;
  pointer: number;
  moves: boolean;
  near: Near;
}

export function useCarry(host: RefObject<HTMLElement>, lab: Lab, now: RefObject<{ plan: Plan | null; near: Near }>, onDrop: (d: Dropped, id: string) => void, onPan: (to: Near) => void) {
  const [carried, setCarried] = useState<Carried | null>(null);
  const press = useRef<Press | null>(null);
  const label = useRef<HTMLDivElement>(null);
  /** A press that carried something is no click. */
  const dragged = useRef(false);

  const stop = useCallback(() => {
    const p = press.current;
    if (p?.moves) host.current?.releasePointerCapture?.(p.pointer);
    press.current = null;
    setCarried(null);
  }, [host]);

  const over = useCallback(
    (id: string, e: PointerEvent): Dropped => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const word = el?.closest<HTMLElement>("[data-of]");
      const group = el?.closest<HTMLElement>("[data-group]");
      const { plan, near } = now.current!;
      const box = host.current!.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left + near.x, e.clientY - box.top + near.y];
      const limb = plan?.limbs.find(({ cell: c }) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h)?.id ?? null;
      return dropOf(lab, id, { id: word?.dataset.of, area: group?.dataset.in ?? limb, group: group?.dataset.group });
    },
    [host, lab, now],
  );

  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      dragged.current = false;
      if (e.button !== 0 || (e.target as HTMLElement).closest(".lm-map-middle, .lm-map-pen")) return;
      const word = (e.target as HTMLElement).closest<HTMLElement>("[data-of]");
      const id = word && lab.points.some((p) => p.id === word.dataset.of) && !word.dataset.rove?.includes("~") ? word.dataset.of! : null;
      if (word && !id) return;
      press.current = { id, from: { x: e.clientX, y: e.clientY }, pointer: e.pointerId, moves: false, near: now.current!.near };
    },
    [lab, now],
  );
  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.pointer !== e.pointerId) return;
      const [dx, dy] = [e.clientX - p.from.x, e.clientY - p.from.y];
      if (!p.moves) {
        if (Math.hypot(dx, dy) <= TUG || (!p.id && p.near.z <= 1)) return;
        p.moves = true;
        dragged.current = true;
        host.current?.setPointerCapture?.(e.pointerId);
      }
      if (!p.id) return onPan({ ...p.near, x: p.near.x - dx, y: p.near.y - dy });
      const dropped = over(p.id, e);
      setCarried((c) => (c?.id === p.id && c.dropped.words === dropped.words && c.dropped.on === dropped.on ? c : { id: p.id!, dropped }));
      place(label.current, host.current, e);
    },
    [host, over, onPan],
  );
  const onPointerUp = useCallback(
    (e: PointerEvent) => {
      const p = press.current;
      if (p?.moves && p.id) onDrop(over(p.id, e), p.id);
      stop();
    },
    [over, onDrop, stop],
  );
  // Escape lets go of it where it was
  useEffect(() => {
    if (!carried) return;
    const down = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      stop();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [carried, stop]);
  return { carried, label, dragged, on: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: stop } };
}

/** The words go with the pointer, on the side where they have room. */
function place(el: HTMLElement | null, host: HTMLElement | null, e: PointerEvent): void {
  if (!el || !host) return;
  const box = host.getBoundingClientRect();
  const [x, y] = [e.clientX - box.left, e.clientY - box.top];
  const left = x + 18 + el.offsetWidth > box.width ? x - 18 - el.offsetWidth : x + 18;
  el.style.transform = `translate(${Math.round(Math.max(0, left))}px, ${Math.round(Math.min(y + 12, box.height - el.offsetHeight))}px)`;
}
