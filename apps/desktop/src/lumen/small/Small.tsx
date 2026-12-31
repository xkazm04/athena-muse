// Her small window: one line over whatever the person is doing (ADR 0225). They write, she answers under it as far as a
// glance needs, and whatever wants room or a signature leads to the main window. It goes when they go on working.

import { type FormEvent, type MouseEvent, useEffect, useLayoutEffect, useRef } from "react";
import { ServiceDown, retryService, UNREACHABLE } from "../../lib/daemon";
import { openInMain, smallHeight, startDrag } from "../../lib/windows";
import { useAppEvents } from "../../ui/useAppEvents";
import { worn } from "../avatar/worn";
import { reasonOf } from "../locale/said";
import { t, useLocale } from "../locale/t";
import { useTalk } from "../partner/live";
import { resolvePrefs, useClockTurn, useLightBy, useLocalPrefs } from "../prefs";
import { whyOf } from "../service/words";
import { Icon, Seal } from "../shell/parts";
import { stopTurn, useComing } from "../shell/turn";
import { Answer } from "./Answer";
import { comes, heard, isBusy, putAway, say, useSmall, useWords, wake, write } from "./store";
import "../theme/palette";
import "../shell/frame.css";
import "../partner/partner.css";
import "./small.css";

/** It never covers more of the screen than this, and scrolls when it has more to say. */
const MOST = 0.5;
/** Room around the line for its shadow; the shell's window is that much larger. */
const AROUND = 24;
/** A click elsewhere is told a moment before another part of this same window has the keyboard. */
const GONE_MS = 120;

export function Small() {
  const phase = useSmall((s) => s.phase);
  const settings = useSmall((s) => s.settings);
  const local = useLocalPrefs((s) => s.local);
  useLocale();
  useLightBy(settings?.look?.light_by);
  useClockTurn();
  useAppEvents(heard, phase === "up");
  useEffect(() => void wake(), []);

  const line = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const here = () => {
      line.current?.focus();
      comes();
    };
    const gone = () => setTimeout(() => !document.hasFocus() && !isBusy() && putAway(), GONE_MS);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      putAway();
    };
    line.current?.focus();
    window.addEventListener("focus", here);
    window.addEventListener("blur", gone);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("focus", here);
      window.removeEventListener("blur", gone);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // the shell's window is as high as what stands in it
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const tell = () => {
      if (screen.availHeight) el.style.maxBlockSize = `${screen.availHeight * MOST - 2 * AROUND}px`;
      void smallHeight(el.offsetHeight + 2 * AROUND);
    };
    tell();
    if (typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(tell);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <div className="lm-small" data-lumen="" {...worn(resolvePrefs(settings, local))}>
      <main ref={card} className="lm-small__card" aria-label={t("small.title")}>
        <Line at={line} />
        <Under />
      </main>
    </div>
  );
}

/** Pressing on what does something does that; everything else moves the window. */
const drag = (e: MouseEvent) => {
  if (e.button === 0 && !(e.target as Element).closest("button, input")) void startDrag();
};

function Line({ at }: { at: React.RefObject<HTMLInputElement> }) {
  const words = useWords();
  const up = useSmall((s) => s.phase === "up" && !s.unmet);
  const coming = useComing((s) => s.turns[""]);
  const asked = useTalk((s) => s.talk?.asked);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (up) say();
  };
  return (
    <form className="lm-small__line" onSubmit={send} onMouseDown={drag}>
      <Seal state={coming ? "working" : "rest"} />
      {/* what was asked stands there, faint, until something else is written */}
      <input ref={at} type="text" dir="auto" autoComplete="off" spellCheck={false} aria-label={t("ask.label")} placeholder={asked ?? t("small.say")} value={words} onChange={(e) => write(e.target.value)} />
      {coming && !words.trim() ? (
        <button type="button" className="lm-small__go" aria-label={t(coming.stopping ? "ask.stopping" : "ask.stop")} title={t(coming.stopping ? "ask.stopping" : "ask.stop")} disabled={coming.stopping} onClick={() => stopTurn("")}>
          {Icon.stop}
        </button>
      ) : (
        <button type="submit" className="lm-small__go" data-send="" aria-label={t("ask.send")} title={t("ask.send")} disabled={!up || !words.trim()}>
          {Icon.send}
        </button>
      )}
    </form>
  );
}

/** What stands under the line: why she cannot answer, or her answer. Nothing, most of the time. */
function Under() {
  const phase = useSmall((s) => s.phase);
  const error = useSmall((s) => s.error);
  const unmet = useSmall((s) => s.unmet);
  const kept = useSmall((s) => s.kept);
  const talk = useTalk((s) => s.talk);
  if (phase === "down") return <Says alert words={error instanceof ServiceDown ? whyOf(error) : reasonOf(error, UNREACHABLE)} way={t("service.retry")} onWay={() => void retryService().then(wake, wake)} />;
  if (phase === "up" && unmet) return <Says words={t("small.unmet")} way={t("small.meet")} onWay={() => void openInMain({ talk: true })} />;
  if (kept) return <Says alert words={t(kept === "key" ? "codes.keys.in_words" : "small.command")} way={t("small.open")} onWay={() => void openInMain({ talk: true })} />;
  return talk ? <Answer talk={talk} /> : null;
}

function Says({ words, way, onWay, alert = false }: { words: string; way: string; onWay: () => void; alert?: boolean }) {
  return (
    <div className="lm-small__under" role={alert ? "alert" : "status"}>
      <p className="lm-small__says">{words}</p>
      <div className="lm-small__ways">
        <button type="button" onClick={onWay}>
          {way}
        </button>
      </div>
    </div>
  );
}
