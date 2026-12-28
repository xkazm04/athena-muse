// Heard words that go by themselves (ADR 0176): where a stage says so, they stand in the question box for a moment and are then
// sent. Escape, any typing or a press on the box keeps them there; talking again waits for what is said next.

import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "../locale/t";
import { useHear } from "./hold";
import { isModifier } from "./keys";

/** Ms the words stand in the box before they go. */
export const GOES_MS = 2000;

interface Goes {
  /** They are about to go. */
  on: boolean;
  /** Whether what stands in the box is only what was heard. */
  only: (text: string) => boolean;
  /** These words, all that stands in the box, go in a moment. */
  begin: (text: string) => void;
  keep: () => void;
}

/** `send` is called once, unless the person keeps the words. `place`: whose box it is. */
export function useGoes(place: string, send: () => void): Goes {
  const [text, setText] = useState<string | null>(null);
  const heard = useRef<string | null>(null);
  const go = useRef(send);
  go.current = send;
  const begin = useCallback((words: string) => {
    heard.current = words;
    setText(words);
  }, []);
  const keep = useCallback(() => {
    heard.current = null;
    setText(null);
  }, []);
  const only = useCallback((words: string) => !words.trim() || words === heard.current, []);

  useEffect(() => keep, [place, keep]);
  // held again: they wait for the rest, and stay when none comes
  const holds = useHear((s) => s.phase !== "idle");
  useEffect(() => {
    if (holds) setText(null);
  }, [holds]);

  useEffect(() => {
    if (text === null) return;
    const id = setTimeout(() => {
      keep();
      go.current();
    }, GOES_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || isModifier(e.code)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      keep();
    };
    const onPress = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(".lm-field") && !e.target.closest(".lm-mic, .lm-send")) keep();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
    };
  }, [text, keep]);

  return { on: text !== null, only, begin, keep };
}

/** Says so above the box, with the way to keep them there. */
export function GoesStrip({ onKeep }: { onKeep: () => void }) {
  return (
    <div className="lm-hear" data-phase="goes">
      <span className="lm-hear__wait" aria-hidden="true" />
      <span className="lm-hear__text" role="status">
        {t("voice.goes")}
      </span>
      <button type="button" className="lm-hear__act" onClick={onKeep}>
        {t("voice.goes.keep")}
      </button>
    </div>
  );
}
