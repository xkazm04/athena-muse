// The small bar at the one that is picked: what can be done with it, one press away, and the rest behind "More". It has a
// place of its own beside the card (names.ts), so it covers neither the card nor a name.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pinned } from "../../canvas/Canvas";
import type { Size, Spot } from "../../canvas/types";
import { useCarry, type CarryStore } from "./carry";

/** What a button does, or a list behind it. */
export interface Act {
  word: string;
  act?: () => void;
  of?: readonly Act[];
  /** What waits for the person's word comes first and is lit. */
  first?: boolean;
}

interface CardBarProps {
  at: Spot;
  label: string;
  /** What is said of it where its card cannot. */
  sign: { is: string; word: string } | null;
  acts: readonly Act[];
  others: { word: string; of: readonly Act[] };
  /** Its list opens upwards: there is no room below. */
  up: boolean;
  store: CarryStore;
  /** One of them is done. */
  onDone: () => void;
  onSize: (size: Size) => void;
  /** Escape: the keyboard goes back to the card. */
  onLeave: () => void;
}

export function CardBar({ at, label, sign, acts, others, up, store, onDone, onSize, onLeave }: CardBarProps) {
  const el = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<readonly Act[] | null>(null);
  const carried = useCarry(store);
  useLayoutEffect(() => {
    if (el.current?.offsetWidth) onSize({ w: el.current.offsetWidth, h: el.current.offsetHeight });
  });
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list) menu.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [list]);
  const run = (a: Act) => {
    if (a.of) return setList(a.of);
    setList(null);
    onDone();
    a.act?.();
    // a button that went with what it did leaves the keyboard nowhere
    requestAnimationFrame(() => document.activeElement === document.body && onLeave());
  };
  const button = (a: Act) => (
    <button key={a.word} type="button" data-first={a.first ? "" : undefined} onClick={() => run(a)}>
      {a.word}
    </button>
  );
  return (
    <Pinned at={at} className="lm-lm-own" hidden={!!carried}>
      <div
        ref={el}
        className="lm-lm-bar"
        style={{ left: 0 }}
        data-panel=""
        role="toolbar"
        aria-label={label}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          if (list) {
            setList(null);
            el.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus({ preventScroll: true });
          } else onLeave();
        }}
        onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setList(null)}
      >
        {sign && (
          <span data-sign={sign.is}>{sign.word}</span>
        )}
        {acts.map(button)}
        {others.of.length > 0 && (
          <button type="button" aria-haspopup="true" aria-expanded={!!list} aria-label={others.word} title={others.word} onClick={() => setList(list ? null : others.of)}>
            <i className="lm-lm-dots" aria-hidden="true" />
          </button>
        )}
        {list && (
          <div ref={menu} className="lm-lm-menu" data-up={up ? "" : undefined} role="group" aria-label={others.word}>
            {list.map(button)}
          </div>
        )}
      </div>
    </Pinned>
  );
}
