// New words in place of the old ones, where a decision is changed out of a list or on the ground.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { LabPoint } from "../../../lib/contract";
import { t } from "../../locale/t";
import { rowsFor, NAME, TEXT, thoughtOf } from "./hand";

interface Words {
  /** What the decision said when these were typed: they are for those words only. */
  over: string;
  words: string;
}
/** What was typed and not saved: Escape closes the field and throws nothing away. */
const typed = new Map<string, Words>();

/** All it says stands in one field: no old sentence is left under a new name unseen. */
export function Reword({ of, waits, onDone, onLeave }: { of: LabPoint; waits: boolean; onDone: (words: string) => void; onLeave: () => void }) {
  const over = thoughtOf(of);
  const had = typed.get(of.id);
  const [words, setWords] = useState(had?.over === over ? had.words : over);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.setSelectionRange(field.current.value.length, field.current.value.length);
  }, []);
  const keep = () => void typed.set(of.id, { over, words });
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (waits) return;
    // should it be refused, they are there again
    keep();
    onDone(words);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      return submit();
    }
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    keep();
    onLeave();
  };
  return (
    <form className="lm-names__reword" onSubmit={submit}>
      <textarea ref={field} value={words} rows={rowsFor(words)} maxLength={NAME + 1 + TEXT} aria-label={t("lab.list.name", { name: of.name })} dir="auto" onChange={(e) => setWords(e.target.value)} onKeyDown={keys} />
      <button type="submit" className="lm-link" data-main="">
        {t("lab.list.save")}
      </button>
      <button
        type="button"
        className="lm-link"
        onClick={() => {
          typed.delete(of.id);
          onLeave();
        }}
      >
        {t("lab.list.stay")}
      </button>
    </form>
  );
}
