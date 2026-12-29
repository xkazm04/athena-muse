// New words in place of the old ones, where a decision is changed out of a list or on the ground.

import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { LabPoint } from "../../../lib/contract";
import { t } from "../../locale/t";
import { thoughtOf } from "./hand";
import { dropHalf, halfOf, keepHalf } from "./half";
import { Words, tooLong } from "./Words";

/** `where`: of what is typed and not saved, which Escape does not throw away. All it says stands there: no old sentence is
 *  left under a new name unseen. */
export function Reword({ of, where, waits, onDone, onLeave }: { of: LabPoint; where: string; waits: boolean; onDone: (words: string) => void; onLeave: () => void }) {
  const [old] = useState(() => thoughtOf(of));
  const [start] = useState(() => halfOf(where) ?? old);
  const [words, setWords] = useState(start);
  const keep = () => keepHalf(where, words, old);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (waits || tooLong(words)) return;
    // should it be refused, they are there again
    keep();
    onDone(words);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || (e.target as Element).tagName !== "TEXTAREA") return;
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
    <form className="lm-names__reword" onSubmit={submit} onKeyDown={keys}>
      <Words start={start} apart={old.includes("\n")} label={t("lab.list.name", { name: of.name })} onType={setWords} />
      <button type="submit" className="lm-link" data-main="">
        {t("lab.list.save")}
      </button>
      <button
        type="button"
        className="lm-link"
        onClick={() => {
          dropHalf(where);
          onLeave();
        }}
      >
        {t("lab.list.stay")}
      </button>
    </form>
  );
}
