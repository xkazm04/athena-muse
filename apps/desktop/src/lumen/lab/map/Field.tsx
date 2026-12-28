// The field one writes in, on the ground, as large as a card. Enter keeps, Escape leaves.

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { CardStyle } from "./measure";
import type { MapWords } from "./words";
import type { Words, Writing } from "./write";

/** Px a new thought's field is high at first: a card with a name and two lines. */
export const NEW_HIGH = 116;

interface FieldProps {
  writing: Writing;
  /** What was typed before the field was drawn anew. */
  typed: Readonly<Words>;
  asking: boolean;
  style: CardStyle;
  words: MapWords;
  /** The name of the area a new thought goes to. */
  into: string | null;
  onType: (part: keyof Words, value: string) => void;
  onKeep: () => void;
  onLeave: () => void;
  onDrop: () => void;
  onStay: () => void;
  /** Tab in a new thought: another area. */
  onNext: (step: 1 | -1) => void;
}

export function Field({ writing, typed, asking, style, words, into, onType, onKeep, onLeave, onDrop, onStay, onNext }: FieldProps) {
  const first = useRef<HTMLTextAreaElement>(null);
  const fresh = writing.kind === "new";
  useEffect(() => {
    const el = first.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const keys = (e: KeyboardEvent) => {
    // what is typed belongs to the field: no key of the map or of the window
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
    } else if (e.key === "Enter" && (e.target as Element).tagName === "TEXTAREA" && (!e.shiftKey || (e.target as HTMLElement).dataset.part === "name")) {
      e.preventDefault();
      if (!e.shiftKey) onKeep();
    } else if (e.key === "Tab" && fresh && !asking) {
      e.preventDefault();
      onNext(e.shiftKey ? -1 : 1);
    }
  };
  const letters = (l: { size: number; line: number; weight: number }, face: string): CSSProperties => ({ font: `${l.weight} ${l.size}px/${l.line}px var(${face})` });
  const name = style.name[fresh ? 2 : writing.tier];
  return (
    <div className="lm-lm-field" data-panel="" role="group" aria-label={fresh ? words.write : words.reword(writing.was.name)} style={{ width: fresh ? style.width[2] : writing.w, minHeight: fresh ? NEW_HIGH : writing.h, padding: `${style.pad.y}px ${style.pad.x}px` }} onKeyDown={keys}>
      {fresh ? (
        <textarea ref={first} dir="auto" rows={2} aria-label={words.write} placeholder={words.write} defaultValue={typed.name} onChange={(e) => onType("name", e.target.value)} style={letters(name, "--lm-heading")} />
      ) : (
        <>
          <textarea ref={first} dir="auto" rows={1} data-part="name" aria-label={words.name} placeholder={words.name} defaultValue={typed.name} onChange={(e) => onType("name", e.target.value)} style={letters(name, "--lm-heading")} />
          <textarea dir="auto" rows={2} aria-label={words.text} placeholder={words.text} defaultValue={typed.text} onChange={(e) => onType("text", e.target.value)} style={{ ...letters(style.text[fresh ? 2 : writing.tier], "--lm-sans"), marginTop: style.gap }} />
        </>
      )}
      <div className="lm-lm-field__foot" role={asking ? "alert" : undefined}>
        {asking ? (
          <>
            <span>{words.lose}</span>
            <button type="button" onClick={onDrop}>
              {words.drop}
            </button>
            <button
              type="button"
              onClick={() => {
                onStay();
                first.current?.focus({ preventScroll: true });
              }}
            >
              {words.stay}
            </button>
          </>
        ) : (
          <>
            <span aria-live="polite">{fresh && into !== null ? words.into(into) : ""}</span>
            <button type="button" onClick={onKeep}>
              {words.keep}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
