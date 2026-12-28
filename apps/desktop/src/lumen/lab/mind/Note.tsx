// What hangs under a name while it is read, as Home's card does: what it says, what else it rests on and what else rests on
// it, each a way there, and what the person can do with it. Or the field they write in.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { isolated, t } from "../../locale/t";

/** Px a note is wide at 100 %. */
export const NOTE = 350;

export interface Tied {
  id: string;
  name: string;
}
export interface Act {
  word: string;
  act?: () => void;
  /** Behind it is a list. */
  of?: readonly Act[];
  /** It waits for the person's word. */
  first?: boolean;
}
interface NoteProps {
  name: string;
  text: string;
  on: readonly Tied[];
  by: readonly Tied[];
  acts: readonly Act[];
  onGo: (id: string) => void;
}
const tiedList = (word: string, of: readonly Tied[], go: (id: string) => void) =>
  of.length > 0 && (
    <>
      <h4>{word}</h4>
      <ul>
        {of.map((o) => (
          <li key={o.id}>
            <button type="button" dir="auto" onClick={() => go(o.id)}>
              {o.name}
            </button>
          </li>
        ))}
      </ul>
    </>
  );

export function Note({ name, text, on, by, acts, onGo }: NoteProps) {
  const [list, setList] = useState<Act | null>(null);
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={name}>
      {text && <p dir="auto">{text}</p>}
      {tiedList(t("lab.mind.on"), on, onGo)}
      {tiedList(t("lab.mind.by"), by, onGo)}
      <div className="lm-mind-acts" role="group" aria-label={t("lab.map.acts", { name: isolated(name) })}>
        {(list?.of ?? acts).map((a, i) => (
          <button key={`${i}${a.word}`} type="button" data-first={a.first || undefined} aria-expanded={a.of ? a === list : undefined} onClick={() => (a.of ? setList(a) : a.act?.())}>
            {a.word}
          </button>
        ))}
        {list && (
          <button type="button" aria-expanded="true" onClick={() => setList(null)}>
            {t("lab.map.close")}
          </button>
        )}
      </div>
    </div>
  );
}

export interface Typed {
  name: string;
  text: string;
}
interface PenProps {
  /** The words it begins with; null for a new thought. */
  was: Typed | null;
  /** What it is about, for one who hears it. */
  label: string;
  /** Something else was asked for while words nobody kept yet stand here. */
  asking: boolean;
  typed: { current: Typed };
  onKeep: () => void;
  onLeave: () => void;
  onDrop: () => void;
  onStay: () => void;
}
/** Enter keeps, Escape leaves; words nobody kept yet are never thrown away unasked. */
export function Pen({ was, label, asking, typed, onKeep, onLeave, onDrop, onStay }: PenProps) {
  const first = useRef<HTMLTextAreaElement>(null);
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
    } else if (e.key === "Enter" && !e.shiftKey && (e.target as Element).tagName === "TEXTAREA") {
      e.preventDefault();
      onKeep();
    }
  };
  const field = (part: keyof Typed, words: string, rows: number) => (
    <textarea ref={part === "name" ? first : undefined} dir="auto" rows={rows} data-part={part} aria-label={words} placeholder={words} defaultValue={typed.current[part]} onChange={(e) => (typed.current[part] = e.target.value)} />
  );
  return (
    <div className="lm-mind-note" data-panel="" role="group" aria-label={label} onKeyDown={keys}>
      {field("name", was ? t("lab.map.name") : t("lab.map.write"), was ? 2 : 3)}
      {was && field("text", t("lab.map.text"), 4)}
      <div className="lm-mind-acts" role={asking ? "alert" : undefined}>
        {asking && <span>{t("lab.map.lose")}</span>}
        <button type="button" data-first="" onClick={asking ? onDrop : onKeep}>
          {asking ? t("lab.map.drop") : t("lab.map.keep")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!asking) return onLeave();
            onStay();
            first.current?.focus({ preventScroll: true });
          }}
        >
          {asking ? t("lab.map.stay") : t("lab.map.close")}
        </button>
      </div>
    </div>
  );
}
