// Speaking in the interview: the frame's own hold to talk (voice/). What was heard is put where they would type it, to
// be read and sent by them.

import { useEffect, useRef, type RefObject } from "react";
import { useHear } from "../voice/hold";
import { HearStrip, Mic } from "../voice/Mic";

/** Puts words where the person writes now, after what stands there. */
export function putWords(root: HTMLElement | null, text: string): void {
  const fields = [...(root?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".lm-tl :is(textarea, input[data-field='say'])") ?? [])];
  const field = fields.find((f) => !f.disabled && !f.closest("[hidden]"));
  if (!field) return;
  const value = field.value.trim() ? `${field.value.trimEnd()} ${text}` : text;
  // a field React writes itself hears of it only like this
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.focus();
}

export function Ears({ of }: { of: RefObject<HTMLElement> }) {
  const heard = useHear((s) => s.heard);
  const seen = useRef(heard.seq);
  useEffect(() => {
    if (heard.seq === seen.current) return;
    seen.current = heard.seq;
    if (heard.text) putWords(of.current, heard.text);
  }, [heard, of]);
  return (
    <div className="lm-iv__ears">
      <HearStrip />
      <Mic />
    </div>
  );
}
