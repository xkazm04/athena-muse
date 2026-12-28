// The field over the canvas one finds with.

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { Insets } from "../../canvas/types";
import { Chevron, Cross } from "./signs";
import type { MapWords } from "./words";

interface FinderProps {
  typed: string;
  /** How many fit, and which of them one stands at; 0: none yet. */
  count: number;
  nth: number;
  insets?: Insets;
  words: MapWords;
  onType: (words: string) => void;
  onStep: (by: 1 | -1) => void;
  onLeave: () => void;
  /** Down into the canvas, at what was found. */
  onEnter: () => void;
}

export function Finder({ typed, count, nth, insets, words, onType, onStep, onLeave, onEnter }: FinderProps) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") return;
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
    } else if (e.key === "Enter" && e.target === field.current) {
      e.preventDefault();
      onStep(e.shiftKey ? -1 : 1);
    } else if (e.key === "ArrowDown" && nth) {
      e.preventDefault();
      onEnter();
    }
  };
  return (
    <div className="lm-lm-bar lm-lm-find" data-panel="" role="search" onKeyDown={keys} style={{ insetBlockStart: (insets?.top ?? 0) + 12, left: `calc(50% + ${((insets?.left ?? 0) - (insets?.right ?? 0)) / 2}px)` }}>
      <input ref={field} type="text" dir="auto" aria-label={words.find} placeholder={words.find} value={typed} onChange={(e) => onType(e.target.value)} />
      <span role="status">{typed.trim() ? words.hits(nth, count) : ""}</span>
      <button type="button" aria-label={words.before} title={words.before} disabled={!count} onClick={() => onStep(-1)}>
        <Chevron to="up" />
      </button>
      <button type="button" aria-label={words.next} title={words.next} disabled={!count} onClick={() => onStep(1)}>
        <Chevron to="down" />
      </button>
      <button type="button" aria-label={words.close} title={words.close} onClick={onLeave}>
        <Cross />
      </button>
    </div>
  );
}
