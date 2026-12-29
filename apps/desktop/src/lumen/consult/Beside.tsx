// What the others say about a question whose own place hears keys, pointer and wheel in its own way (the lab's map): it
// stands beside the question and outside of that place, so none of its presses is one of the map's (consult.md). The
// buttons are where the question is; whichever was pressed last, or came last, is the one it stands beside.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { KeyProvider } from "../../lib/contract";
import { closePop, usePop, useSheet } from "../shell/state";
import { Consent } from "./Consent";
import { atEdge, besides, UNPLACED, type Side, type Spot } from "./place";
import { latest, onMoves, useConsult } from "./store";
import { Reasons, Verdict } from "./Voices";

interface BesideProps {
  /** The line of what came back stands here, and not under the question itself. */
  line: boolean;
  /** A maker's own answer goes into the person's own words; without it nothing can be taken now. */
  onTake?: (text: string, from: KeyProvider) => void;
}

/** The question is out of sight: moved out of the window, or too small to be read. */
const unseen = (q: DOMRect, el: Element): boolean => q.right <= 0 || q.left >= window.innerWidth || q.bottom <= 0 || q.top >= window.innerHeight || !!el.closest('[data-far="far"]');

export function Beside({ line, onTake }: BesideProps) {
  const at = useConsult((s) => s.at);
  const panel = useConsult((s) => s.panel);
  const c = useConsult(latest);
  const problem = useConsult((s) => s.problem);
  const pop = usePop((s) => s.open);
  const open = pop === "consult";
  /** The asking whose line the person closed. */
  const [closed, setClosed] = useState<string | null>(null);
  const said = c?.id ?? (problem ? "problem" : null);
  const lines = line && !pop && !!said && said !== closed;
  const shows = !!at && (open || lines);
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);

  useLayoutEffect(() => {
    if (!shows || !at) return setSpot(null);
    let soon = 0;
    const place = () => {
      const p = box.current;
      if (!p || !at.el.isConnected) return;
      const asks = at.el.closest("[data-asks]") ?? at.el;
      const q = asks.getBoundingClientRect();
      if (!open && unseen(q, asks)) return setSpot(null);
      const reads: Side = getComputedStyle(p).direction === "rtl" ? "left" : "right";
      // away from what the question hangs on, else where the line of reading goes on
      const sidesOf = (el: Element): readonly Side[] => ((el.closest<HTMLElement>("[data-out]")?.dataset.out ?? reads) === "left" ? ["left", "right"] : ["right", "left"]);
      // on the map and in her panel at once: beside either of them, and over neither
      const all = [asks, ...document.querySelectorAll("[data-lumen] [data-asks]")].filter((el, i, of) => of.indexOf(el) === i && (el === asks || !unseen(el.getBoundingClientRect(), el)));
      const boxes = all.map((el) => el.getBoundingClientRect());
      const high = p.offsetHeight;
      const tried = [...all.flatMap((el, i) => sidesOf(el).map((side) => () => besides(boxes[i]!, high, side, boxes))), ...sidesOf(asks).map((side) => () => besides(q, high, side))];
      let to: Spot | null = null;
      for (const one of tried) if ((to = one())) break;
      to ??= atEdge(at.el.getBoundingClientRect(), high, sidesOf(asks)[0]!);
      setSpot((was) => (was && was.left === to!.left && was.top === to!.top && was.inlineSize === to!.inlineSize ? was : to));
    };
    // it goes along with the map, once for each picture of it
    const moved = () => {
      soon ||= requestAnimationFrame(() => {
        soon = 0;
        place();
      });
    };
    place();
    const off = onMoves(moved);
    const sees = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(moved);
    if (box.current) sees?.observe(box.current);
    window.addEventListener("resize", moved);
    return () => {
      cancelAnimationFrame(soon);
      off();
      sees?.disconnect();
      window.removeEventListener("resize", moved);
    };
  }, [shows, open, at, panel]);

  // Escape is theirs before it is anybody else's: heard here from the first moment of the place, so before every layer
  // of it that listens the same way later
  const escape = useRef<() => boolean>(() => false);
  escape.current = () => {
    if (useSheet.getState().open) return false;
    if (open) return closePop();
    if (!lines || !spot) return false;
    if (box.current?.contains(document.activeElement)) at?.el.focus({ preventScroll: true });
    setClosed(said);
    return true;
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || !escape.current()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  if (!shows || !at) return null;
  return createPortal(
    <div ref={box} className="lm-popwrap lm-cs-float" data-line={open ? undefined : ""} style={spot ?? (open ? UNPLACED : { visibility: "hidden" })}>
      {!open ? <Verdict /> : panel === "who" ? <Consent /> : <Reasons onTake={onTake} />}
    </div>,
    at.el.closest<HTMLElement>("[data-lumen]") ?? document.body,
  );
}
