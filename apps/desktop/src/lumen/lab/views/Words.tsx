// The fields a decision or an area is written in. Its name and what else it says stand apart, so that new words for the one
// never take the other away unseen; and what is too long is said beside the field, where nothing of it is cut.

import { useId, useLayoutEffect, useRef, useState } from "react";
import { LAB_OWN_TEXT_MAX } from "../../../lib/contract";
import { t } from "../../locale/t";
import { rowsFor } from "./hand";

export interface WordsProps {
  /** The first line is the name, the rest what else it says. */
  start: string;
  /** Both have words already, or had: each has a field of its own. */
  apart: boolean;
  label: string;
  onType: (words: string) => void;
  /** Why it was not taken. */
  refused?: string;
}
export const tooLong = (words: string): number => Math.max(0, words.trim().length - LAB_OWN_TEXT_MAX);

export function Words({ start, apart, label, onType, refused = "" }: WordsProps) {
  const [name, rest] = apart ? [start.split("\n")[0]!, start.split("\n").slice(1).join("\n")] : [start, ""];
  const now = useRef({ name, rest });
  const [over, setOver] = useState(tooLong(start));
  const first = useRef<HTMLTextAreaElement>(null);
  const why = useId();
  // before the next key comes: whoever writes fast goes on in it
  useLayoutEffect(() => {
    const el = first.current!;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const types = (part: "name" | "rest", words: string) => {
    now.current[part] = words;
    const all = apart ? `${now.current.name}\n${now.current.rest}` : now.current.name;
    setOver(tooLong(all));
    onType(all);
  };
  const said = refused || (over ? t("lab.write.long", { n: over, most: LAB_OWN_TEXT_MAX }) : "");
  return (
    <>
      <textarea ref={first} dir="auto" data-caret="" rows={apart ? 1 : rowsFor(name)} aria-label={label} placeholder={label} aria-describedby={said ? why : undefined} defaultValue={name} onChange={(e) => types("name", e.target.value)} />
      {apart && <textarea dir="auto" rows={rowsFor(rest)} aria-label={t("lab.write.rest")} placeholder={t("lab.write.rest")} defaultValue={rest} onChange={(e) => types("rest", e.target.value)} />}
      {said && (
        <p id={why} className="lm-lab-refused" role="alert" dir="auto">
          {said}
        </p>
      )}
    </>
  );
}
