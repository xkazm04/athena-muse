// The microphone of the line: held while they speak, by hand or with Space. What was heard waits in the line.

import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from "react";
import { t } from "../locale/t";
import { beginHold, cancelHold, finishHold, useHear } from "../voice/hold";

export function Mic() {
  const on = useHear((s) => s.phase === "opening" || s.phase === "listening");
  const at = useRef<HTMLButtonElement>(null);
  // how loud it is, without drawing the line again for every moment of it
  useEffect(() => useHear.subscribe((s) => at.current?.style.setProperty("--lm-small-level", s.level.toFixed(2))), []);
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    void beginHold("button");
  };
  const up = () => void (useHear.getState().via === "button" && finishHold());
  const key = (go: () => void) => (e: KeyboardEvent) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) go();
  };
  return (
    <button
      ref={at}
      type="button"
      className="lm-small__mic"
      aria-label={t("voice.mic.label")}
      title={t("voice.mic.label")}
      aria-pressed={on}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => cancelHold()}
      onKeyDown={key(() => void beginHold("button"))}
      onKeyUp={key(up)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      </svg>
    </button>
  );
}
