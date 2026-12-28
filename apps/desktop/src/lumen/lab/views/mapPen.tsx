// Where a thought is written on the map, in the place and the letters it will stand in. Enter puts it down and goes on
// to the next, Tab goes on with one that rests on it, Escape puts it down and ends, and an empty line just closes. Also rewords a name in its place.

import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { SENTENCE, TEXT } from "./hand";
import { PEN } from "./map.words";
import { AREA_SAYS } from "./mapHand";
import { Sign } from "./mapWord";

export type Ends = "next" | "under" | "end";

export interface PenProps {
  value: string;
  onValue: (value: string) => void;
  /** What it says beyond its name: both are seen while one of them is reworded. */
  more?: string;
  onMore: (more: string) => void;
  /** Puts down what is written, and how the person goes on. `left`: they are somewhere else already. */
  onDone: (how: Ends, left?: boolean) => void;
  onLeave: () => void;
  /** Several lines were pasted: each is a thought of its own. */
  onLines: (lines: string[]) => void;
  /** It rewords something: there is no next one. */
  renames: boolean;
  /** It will be an area, or is one. */
  area: boolean;
  /** Why it was not taken. */
  trouble: string | null;
  /** Where the caret stood, when the field was somewhere else before: the words are kept outside of it, and so is this. */
  caret: readonly [number, number] | null;
  onCaret: (at: readonly [number, number]) => void;
  room: number;
  /** Px of height it may take; without it, as many as the words need. */
  high?: number;
  weight: number;
}

export function PenLine({ value, onValue, more, onMore, onDone, onLeave, onLines, renames, area, trouble, caret, onCaret, room, high, weight }: PenProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const rest = useRef<HTMLTextAreaElement>(null);
  const most = area ? AREA_SAYS : SENTENCE;
  const says = trouble ?? (value.length >= most ? PEN.full(most) : null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (caret) el.setSelectionRange(...caret);
    else if (renames) el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it opens, not with every letter
  }, []);
  useLayoutEffect(() => {
    for (const el of [ref.current, rest.current]) {
      if (!el) continue;
      // where it may not take all it needs, it takes whole lines
      const line = parseFloat(getComputedStyle(el).lineHeight) || 1;
      const top = el === ref.current && high ? Math.max(1, Math.floor(high / line + 0.2)) * line : Infinity;
      el.style.blockSize = "0px";
      el.style.blockSize = `${Math.min(el.scrollHeight, top)}px`;
      // of a sentence longer than the room here, the line that is written stays in sight
      if (el.scrollHeight > top && el.selectionEnd === el.value.length) el.scrollTop = el.scrollHeight;
    }
  }, [value, more, room, high]);
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    // a language written through an editor uses Enter itself
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onDone(renames ? "end" : "next");
    } else if (e.key === "Tab") {
      // on to what it says, and back
      if (more !== undefined && (e.currentTarget === ref.current) !== e.shiftKey) return;
      e.preventDefault();
      onDone(renames || e.shiftKey ? "end" : "under");
    } else if (e.key === "Escape") {
      e.preventDefault();
      // it means done: words are never thrown away, unless they are there already
      if (value.trim() && !trouble) onDone("end");
      else onLeave();
    }
  };
  return (
    <span className="lm-map-pen" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && onDone("end", true)} style={{ inlineSize: `${room}px`, "--lm-map-weight": weight } as CSSProperties}>
      <textarea
        ref={ref}
        rows={1}
        dir="auto"
        value={value}
        maxLength={most}
        aria-label={PEN.label}
        aria-invalid={trouble ? true : undefined}
        placeholder={renames ? undefined : area ? PEN.area : PEN.holder}
        spellCheck
        onChange={(e) => {
          onCaret([e.target.selectionStart, e.target.selectionEnd]);
          onValue(e.target.value.replace(/\n/g, " "));
        }}
        onSelect={(e) => onCaret([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])}
        onKeyDown={onKeyDown}
        onPaste={(e) => {
          const lines = e.clipboardData.getData("text").split(/\r?\n/).map((l) => l.replace(/^[\s\-*•·]+/, "").trim()).filter(Boolean);
          if (renames || area || lines.length < 2) return;
          e.preventDefault();
          onLines([`${value}${lines[0]!}`, ...lines.slice(1)]);
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
      {more === undefined ? null : (
        <textarea ref={rest} className="lm-map-pen__more" rows={1} dir="auto" value={more} maxLength={TEXT} aria-label={PEN.says} spellCheck onChange={(e) => onMore(e.target.value.replace(/\n/g, " "))} onKeyDown={onKeyDown} onPointerDown={(e) => e.stopPropagation()} />
      )}
      {says ? (
        <span className="lm-map-pen__trouble" role="alert">
          <Sign mark="clash" />
          {says}
        </span>
      ) : null}
    </span>
  );
}
