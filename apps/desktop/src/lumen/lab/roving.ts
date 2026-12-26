// One Tab stop for the whole canvas, arrows inside it (the roving tabindex). The members are the elements
// marked `data-rove`, by the id of what they name, so the place is kept when a round moves them. An arrow
// goes to the nearest one as they stand on screen, so it is mirrored under Arabic by itself.

import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export type Way = "left" | "right" | "up" | "down";
const WAYS: Record<string, Way> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/** A step aside counts this much more than a step on, so an arrow keeps to its row or its column. */
const ASIDE = 3;
/** Px two boxes may share and still stand beside or over each other. */
const EDGE = 2;

/** The nearest box from `from` in one direction; -1 when nothing stands there. */
export function nearest(from: Box, boxes: readonly Box[], way: Way): number {
  let best = -1;
  let least = Infinity;
  const across = way === "left" || way === "right";
  const mid = (b: Box) => (across ? (b.top + b.bottom) / 2 : 0);
  boxes.forEach((b, i) => {
    const on =
      way === "left" ? from.left - b.right : way === "right" ? b.left - from.right : way === "up" ? from.top - b.bottom : b.top - from.bottom;
    if (on < -EDGE) return;
    // beside: how far its middle stands from this one's; over or under: only how far apart their sides are,
    // and among those over one another the one that begins nearest
    const aside = across ? Math.abs(mid(b) - mid(from)) : Math.max(0, b.left - from.right, from.left - b.right) + Math.min(Math.abs(b.left - from.left), Math.abs(b.right - from.right)) / 100;
    const cost = Math.max(0, on) + ASIDE * aside;
    if (cost < least) {
      least = cost;
      best = i;
    }
  });
  return best;
}


/** The member that names `id`. */
export const memberOf = (root: ParentNode | null, id: string) => [...(root?.querySelectorAll<HTMLElement>("[data-rove]") ?? [])].find((el) => el.dataset.rove === id) ?? null;

export interface Roving {
  /** The tabIndex of the member that names `id`. */
  tab: (id: string) => 0 | -1;
  onKeyDown: (e: KeyboardEvent) => void;
  onFocus: (e: FocusEvent) => void;
  /** Makes `id` the member Tab lands on. */
  put: (id: string) => void;
}

/** `ids` are the members in reading order: the first holds the Tab stop until the person moves it, and so
 *  does the nearest one left when the one they were on is gone. */
export function useRoving(host: RefObject<HTMLElement>, ids: readonly string[]): Roving {
  const [at, setAt] = useState<string | null>(null);
  const before = useRef(ids);
  let here = at !== null && ids.includes(at) ? at : null;
  if (here === null && at !== null) {
    // the one it stood on is gone: the next one of the old order that is still here, else the one before
    const old = before.current;
    const i = old.indexOf(at);
    here = old.slice(i + 1).find((id) => ids.includes(id)) ?? old.slice(0, Math.max(0, i)).reverse().find((id) => ids.includes(id)) ?? null;
  }
  const now = here ?? ids[0] ?? null;
  const known = useRef(ids);
  known.current = ids;
  useEffect(() => {
    before.current = ids;
    if (at !== null && now !== at) setAt(now);
  }, [ids, at, now]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const root = host.current;
      if (!root || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const own = (e.target as HTMLElement).closest<HTMLElement>("[data-rove]");
      if (!own || !root.contains(own)) return;
      const here = new Set(known.current);
      const all = [...root.querySelectorAll<HTMLElement>("[data-rove]")].filter((el) => here.has(el.dataset.rove!));
      let to: HTMLElement | undefined;
      if (e.key === "Home") to = all[0];
      else if (e.key === "End") to = all[all.length - 1];
      else {
        const way = WAYS[e.key];
        if (!way) return;
        const others = all.filter((el) => el !== own);
        to = others[nearest(own.getBoundingClientRect(), others.map((el) => el.getBoundingClientRect()), way)];
      }
      e.preventDefault();
      e.stopPropagation();
      to?.focus({ preventScroll: false });
    },
    [host],
  );
  const onFocus = useCallback((e: FocusEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-rove]")?.dataset.rove;
    if (id) setAt(id);
  }, []);
  const tab = useCallback((id: string) => (id === now ? 0 : -1), [now]);
  return { tab, onKeyDown, onFocus, put: setAt };
}
