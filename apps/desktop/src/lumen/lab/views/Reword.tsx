// New words in place of the old ones, where a decision is changed out of a list or on the ground.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { LabPoint } from "../../../lib/contract";
import { saysMore, SENTENCE, TEXT, wordsOf } from "./hand";
import { LIST } from "./names.words";

interface Words {
  /** What the decision said when these were typed: they are for those words only. */
  over: string;
  words: string;
  text: string;
}
/** What was typed and not saved: Escape closes the field and throws nothing away. */
const typed = new Map<string, Words>();
const saysOf = (of: LabPoint) => `${of.name}\n${of.text}`;

export interface RewordSays {
  name: string;
  text: string;
  save: string;
  stay: string;
}

/** Where the text says more than the name, it stands under it and can be changed too: otherwise the old sentence would be
 *  left under a new name. */
export function Reword({ of, waits, says, onDone, onLeave }: { of: LabPoint; waits: boolean; says?: RewordSays; onDone: (words: string, text?: string) => void; onLeave: () => void }) {
  const { name, text: more_, save, stay } = says ?? { name: LIST.name(of.name), text: LIST.text(of.name), save: LIST.save, stay: LIST.stay };
  const more = saysMore(of);
  const had = typed.get(of.id);
  const kept = had?.over === saysOf(of) ? had : undefined;
  const [words, setWords] = useState(kept?.words ?? wordsOf(of));
  const [text, setText] = useState(kept?.text ?? of.text);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  const keep = () => void typed.set(of.id, { over: saysOf(of), words, text });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (waits) return;
    // should it be refused, they are there again
    keep();
    onDone(words, more ? text : undefined);
  };
  const leave = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    keep();
    onLeave();
  };
  return (
    <form className="lm-names__reword" onSubmit={submit}>
      <input ref={input} value={words} maxLength={SENTENCE} aria-label={name} dir="auto" autoFocus onChange={(e) => setWords(e.target.value)} onKeyDown={leave} />
      {more ? <textarea value={text} rows={3} maxLength={TEXT} aria-label={more_} dir="auto" onChange={(e) => setText(e.target.value)} onKeyDown={leave} /> : null}
      <button type="submit" className="lm-link" data-main="">
        {save}
      </button>
      <button
        type="button"
        className="lm-link"
        onClick={() => {
          typed.delete(of.id);
          onLeave();
        }}
      >
        {stay}
      </button>
    </form>
  );
}
