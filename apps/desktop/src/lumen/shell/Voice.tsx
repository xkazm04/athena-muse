// Where Athena's replies appear (DESIGN.md), behind the Replies chip, Floating by default:
// - Floating: a bubble beside what she points at, its tail reaching the lens, clear of the lens, its
//   caption and any panel she presents whole; with nothing to point at, above the question box. A finished
//   reply comes to rest after a while, and at once when a panel or the sheet opens: in the dock's first cell,
//   beside the question box, its line read there in whole lines (it scrolls when longer), over no panel. A stage
//   that asks (the setup, a build-up) puts a <VoiceSlot/> at the top of its panel, and her words stand there.
// - Header: an island in the bar, two lines, opening downward while she speaks or while hovered.
// - Corner: the dock's first cell, three lines; a longer reply keeps the whole of itself as the tooltip.

import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { getLocale, dirOf, t } from "../locale/t";
import { talkRead } from "../home/store";
import { useAim, type Aim } from "./attention";
import { Seal } from "./parts";
import { fitWholeLines } from "./lines";
import { useLayers, useSheet } from "./state";
import { toHash } from "../../main/route";
import { runTurn } from "./turn";
import { TrialEnded } from "../trial/Ended";
import { endOf } from "../trial/words";
import { finishTyping, stoodWhole, useAway, useThreadSpeaks, useVoice } from "./words";
import { ReadControls } from "../voice/Mic";
import { Remembered } from "../places/Remembered";
import { ProseLines, proseText } from "../../ui/Prose";
import { Named } from "../many/named";

/** Her words without the line that says why they ended, which stands under them (`Why`); a reply that is
 *  that line alone keeps it. */
const wordsOf = ({ full, why }: { full: string; why: string }): string => (why && full.length > why.length ? full.slice(0, -why.length - 1) : full);

/** Why the reply ended early, in its own place: a long reply scrolls or is clamped above it. */
function Why() {
  const why = useVoice((s) => (s.full.length > s.why.length ? s.why : ""));
  return why ? (
    <p className="lm-why" aria-live="polite" dir="auto">
      {why}
    </p>
  ) : null;
}

/** The words, typed so far and the rest held in place, so the reply never changes size while she types.
 *  They come through the prose door (ui/Prose.tsx) as one run of lines in this paragraph: no mark of
 *  markdown shows, a table reads a line per row, and a clamp or a whole-line fit counts every line. */
function Line({ clampRef, bare = false }: { clampRef?: Ref<HTMLParagraphElement>; /** Only what the person asked. */ bare?: boolean }) {
  const said = useVoice(wordsOf);
  const full = bare ? "" : said;
  const shown = useVoice((s) => s.shown);
  const you = useVoice((s) => s.you);
  const failed = useVoice((s) => s.failed);
  // a streaming turn's words are all shown as they come: its last block is read provisionally
  const live = useVoice((s) => s.speaking && s.shown >= s.full.length);
  return (
    <p className="lm-line" ref={clampRef} aria-live="polite" dir="auto" data-failed={failed ? "" : undefined}>
      {you ? <span className="lm-you">{t("voice.you", { text: you })}</span> : null}
      {/* her words take their direction from themselves (ADR 0089): a reply in another script than the
          page still reads whole, its stops at its own end */}
      <bdi>
        <ProseLines text={full} shown={shown} live={live} restClass="lm-rest" />
      </bdi>
    </p>
  );
}

/** The free trial ended under her reply in a project: how to go on stands where the reason would. */
function Ways({ end }: { end: "used_up" | "little" }) {
  const you = useVoice((s) => s.you);
  const where = useVoice((s) => s.where);
  return <TrialEnded end={end} again={you ? () => void runTurn(you, where ?? undefined) : undefined} />;
}

/** A reply counts as read once it stood here whole, in a window that could be seen. */
function useStood(): void {
  const seq = useVoice((s) => s.seq);
  const whole = useVoice((s) => !s.speaking && !s.lost && s.full !== "" && s.shown >= s.full.length);
  const talked = useThreadSpeaks();
  useEffect(() => {
    if (!whole) return;
    const saw = () => {
      if (document.hidden) return;
      stoodWhole(seq);
      if (talked) talkRead();
    };
    saw();
    document.addEventListener("visibilitychange", saw);
    return () => document.removeEventListener("visibilitychange", saw);
  }, [seq, whole, talked]);
}

/** The same where there is room for a line alone. */
const WaysLink = () => (
  <a className="lm-link" href={toHash({ view: "settings", item: "engine" })}>
    {t("trial.way_on")}
  </a>
);

/** Her seal, her name, what she is doing, and her words. `roomy`: what is to be chosen under them has room here. */
export function VoiceBody({ compact = false, roomy = false, clampRef }: { compact?: boolean; roomy?: boolean; clampRef?: Ref<HTMLParagraphElement> }) {
  const speaking = useVoice((s) => s.speaking);
  const doing = useVoice((s) => s.doing);
  const simulated = useVoice((s) => s.simulated);
  const typing = useVoice((s) => s.shown < s.full.length);
  const lost = useVoice((s) => s.lost);
  const remembered = useVoice((s) => s.remembered);
  const ways = useVoice((s) => (s.failed && !s.speaking ? endOf(s.code) : null));
  // the reason alone is no words of hers: the ways on say it
  const words = useVoice((s) => s.full !== s.why);
  useStood();
  return (
    <div className="lm-voice" data-speaking={speaking ? "" : undefined} data-compact={compact ? "" : undefined}>
      <Seal state={speaking ? "working" : "rest"} small />
      <div className="lm-say">
        <div className="lm-who">
          <span>{t("brand.name")}</span>
          {simulated ? <span className="lm-who__sim">{t("voice.simulated")}</span> : null}
          {doing ? <span className="lm-who__doing">{doing}</span> : null}
          {typing ? (
            <button type="button" onClick={finishTyping}>
              {t("voice.skip")}
            </button>
          ) : null}
          {lost ? (
            <button type="button" className="lm-who__retry" onClick={lost}>
              {t("ask.lost.retry")}
            </button>
          ) : null}
          <ReadControls />
        </div>
        <Named>
          <Line clampRef={clampRef} bare={ways !== null && roomy && !words} />
        </Named>
        {ways ? roomy ? <Ways end={ways} /> : <WaysLink /> : null}
        {ways && roomy ? null : <Why />}
        {remembered.map((m) => (
          <Remembered key={m.id} memory={m} />
        ))}
      </div>
    </div>
  );
}

// ---------- a stage's own place for her words (Floating) ----------

const useSlot = create<{ el: HTMLElement | null }>()(() => ({ el: null }));

/** Placed at the top of the panel that asks (the setup, a build-up): floating replies stand here. */
export function VoiceSlot() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    useSlot.setState({ el: ref.current });
    return () => useSlot.setState({ el: null });
  }, []);
  return <div ref={ref} className="lm-vslot" />;
}

// ---------- Floating ----------

/** On her own page no dock stands under it: only the way through the page, which it stays clear of. */
const NO_DOCK = 72;

const FOLD_MIN_MS = 3500;
const FOLD_PER_CHAR_MS = 45;
const FOLD_MAX_MS = 9000;

export function foldAfter(text: string): number {
  return Math.min(FOLD_MAX_MS, FOLD_MIN_MS + text.length * FOLD_PER_CHAR_MS);
}

interface Place {
  x: number;
  y: number;
  side: "l" | "r" | "t" | "b" | "none";
  tail: number;
}

/**
 * Beside the point she looks at (after it in the reading direction, before it, below, above: the first
 * place that fits between the bar and the question box and lets the tail reach the lens), else above her where
 * she stands in the corner (`her`), its tail to her; without her above the question box with no tail. While the
 * sheet is open the bubble keeps to the sheet's start side. A reply at rest (`folded`) stands in the dock's
 * first cell (`rest`: its start and its foot), where it covers no panel; with no such cell, just above the
 * question box.
 */
export function placeBubble(
  frame: { w: number },
  bubble: { w: number; h: number },
  bounds: { top: number; bottom: number; end: number },
  aim: Aim | null,
  folded: boolean,
  rtl = false,
  rest?: { x: number; bottom: number },
  her?: { x: number; y: number; w: number },
): Place {
  const { w, h } = bubble;
  const { top, bottom, end } = bounds;
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  if (folded && rest) return { x: rest.x, y: rest.bottom - h, side: "none", tail: 0 };
  const T = folded ? null : aim;
  if (T) {
    const fits = (s: Place["side"], px: number, py: number) =>
      px >= 20 &&
      px + w <= end &&
      py >= top &&
      py + h <= bottom &&
      (s === "l" || s === "r" ? T.cy >= py + 18 && T.cy <= py + h - 18 : T.cx >= px + 22 && T.cx <= px + w - 22);
    const right: [Place["side"], number, number] = ["l", T.x + T.w + 18, cl(T.cy - h / 2, top, bottom - h)];
    const left: [Place["side"], number, number] = ["r", T.x - 18 - w, cl(T.cy - h / 2, top, bottom - h)];
    const cands: [Place["side"], number, number][] = [
      ...(rtl ? [left, right] : [right, left]),
      ["t", cl(T.cx - w / 2, 20, end - w), T.y + T.h + 16],
      ["b", cl(T.cx - w / 2, 20, end - w), T.y - 16 - h],
    ];
    const c = cands.find(([s, px, py]) => fits(s, px, py));
    if (c) {
      const [side, x, y] = c;
      const tail = side === "l" || side === "r" ? cl(T.cy - y, 18, h - 18) : cl(T.cx - x, 22, w - 22);
      return { x, y, side, tail };
    }
  }
  if (her && !folded) {
    const x = cl(rtl ? her.x + her.w - w : her.x, 20, end - w);
    return { x, y: Math.max(top, her.y - 13 - h), side: "b", tail: cl(her.x + her.w / 2 - x, 22, w - 22) };
  }
  return { x: Math.min(frame.w / 2 - w / 2, end - w), y: bottom + (folded ? 8 : 0) - h, side: "none", tail: 0 };
}

/** `slotted`: only where the stage has a place for it; put away there, it is gone (home/Reply.tsx). */
export function Bubble({ slotted = false }: { slotted?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLElement>(null);
  const full = useVoice((s) => s.full);
  const you = useVoice((s) => s.you);
  const seq = useVoice((s) => s.seq);
  const speaking = useVoice((s) => s.speaking);
  const aim = useAim((s) => s.aim);
  const slot = useSlot((s) => s.el);
  const layered = useLayers((s) => s.focused !== null || s.record !== null);
  const sheetOpen = useSheet((s) => s.open);
  const [folded, setFolded] = useState(false);
  const [closed, setClosed] = useState(false);
  const [hover, setHover] = useState(false);
  const away = useAway(); // another project's words wait there
  const ways = useVoice((s) => s.failed && endOf(s.code) !== null); // something is to be chosen in it
  const empty = (!full && !you) || away;

  // Her next reply opens it again, folded or hidden.
  useEffect(() => {
    setFolded(false);
    setClosed(false);
  }, [seq]);

  // A finished reply comes to rest in the dock after a while, the longer the reply the later, even while
  // the lens still marks what she pointed at: the bubble covers a panel only while she speaks.
  useEffect(() => {
    if (speaking || empty || hover || ways) return;
    const tm = setTimeout(() => setFolded(true), foldAfter(full));
    return () => clearTimeout(tm);
  }, [speaking, empty, hover, full, seq, ways]);

  // Opening a layer or the signature sheet is the reader's own move: a finished reply steps aside at once.
  useEffect(() => {
    if ((layered || sheetOpen) && !speaking) setFolded(true);
  }, [layered, sheetOpen, speaking]);

  // At rest in the dock its whole line reads there, so hovering or focusing it no longer opens it.
  const isFolded = folded && !speaking;

  useLayoutEffect(() => {
    const el = ref.current;
    const frame = el?.closest<HTMLElement>("[data-lumen]");
    if (!el || !frame) return;
    const place = () => {
      const f = frame.getBoundingClientRect();
      const bar = frame.querySelector("[data-lm-bar]")?.getBoundingClientRect();
      const ask = frame.querySelector("[data-lm-ask]")?.getBoundingClientRect();
      const sheet = sheetOpen ? frame.querySelector("[data-lm-sheet]")?.getBoundingClientRect() : undefined;
      const rtl = dirOf(getLocale()) === "rtl";
      // She stands in the corner: her words come from her, and at rest they stand on her line.
      const corner = frame.querySelector(".lm-hc__her")?.getBoundingClientRect();
      const her = corner?.width ? { x: corner.left - f.left, y: corner.top - f.top, w: corner.width } : undefined;
      el.toggleAttribute("data-her", !!her);
      // At rest: the dock's first cell, beside her when she is there, and as tall as the dock above the
      // question box's foot.
      const cell = isFolded ? (frame.querySelector(".lm-hc__side") ?? frame.querySelector(".lm-dock__voice"))?.getBoundingClientRect() : undefined;
      const dock = isFolded ? frame.querySelector("[data-lm-dock]")?.getBoundingClientRect() : undefined;
      const foot = frame.querySelector(".lm-hc__line")?.getBoundingClientRect().top ?? ask?.bottom;
      const rest = cell && dock && foot && cell.width > 0 ? { x: cell.left - f.left, bottom: foot - f.top } : undefined;
      if (rest && cell && dock && foot) {
        el.style.setProperty("--lm-rest-w", `${Math.round(cell.width)}px`);
        el.style.setProperty("--lm-rest-h", `${Math.round(foot - dock.top - 6)}px`);
      } else {
        el.style.removeProperty("--lm-rest-w");
        el.style.removeProperty("--lm-rest-h");
      }
      // the dock's height rarely holds a whole number of lines: the last one shown is never cut through
      fitWholeLines(el.querySelector<HTMLElement>(".lm-line"));
      const w = el.offsetWidth;
      let end = f.width - 20;
      if (sheet) end = rtl ? end : Math.max(20 + w, Math.min(end, sheet.left - f.left - 12));
      const p = placeBubble(
        { w: f.width },
        { w, h: el.offsetHeight },
        { top: (bar ? bar.bottom - f.top : 64) + 10, bottom: (ask ? ask.top - f.top : f.height - NO_DOCK) - 12, end },
        aim,
        isFolded,
        rtl,
        rest,
        her,
      );
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.dataset.side = p.side;
      // The tail is placed by the same measured, physical coordinates as the bubble (a 12 px square, turned).
      const tail = tailRef.current;
      if (tail) {
        const [cw, ch] = [el.clientWidth, el.clientHeight];
        const at: Record<Place["side"], [number, number]> = { l: [-7, p.tail - 6], r: [cw - 5, p.tail - 6], t: [p.tail - 6, -7], b: [p.tail - 6, ch - 5], none: [0, 0] };
        const [x, y] = at[p.side];
        tail.style.left = `${x}px`;
        tail.style.top = `${y}px`;
      }
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  });

  if (slot) return empty ? null : createPortal(<VoiceBody roomy />, slot);
  if (empty || slotted) return null;
  return (
    <div
      ref={ref}
      className="lm-bubble"
      role="status"
      tabIndex={0}
      aria-label={t("voice.bubble")}
      data-folded={isFolded ? "" : undefined}
      data-closed={closed ? "" : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <i ref={tailRef} className="lm-tail" aria-hidden="true" />
      <VoiceBody roomy />
      <button
        type="button"
        className="lm-bx"
        aria-label={t("voice.hide")}
        title={t("voice.hide.title")}
        onClick={(e) => {
          e.stopPropagation();
          setClosed(true);
        }}
      >
        <i aria-hidden="true" />
      </button>
    </div>
  );
}

// ---------- Header ----------

export function Island() {
  const speaking = useVoice((s) => s.speaking);
  const seq = useVoice((s) => s.seq);
  const away = useAway();
  const empty = useVoice((s) => !s.full && !s.you) || away;
  const [hover, setHover] = useState(false);
  const [lingering, setLingering] = useState(false);
  useEffect(() => {
    if (speaking || !seq) return;
    setLingering(true);
    const tm = setTimeout(() => setLingering(false), 4500);
    return () => clearTimeout(tm);
  }, [speaking, seq]);
  const open = speaking || hover || lingering;
  // Open, its line ends above the panels in whole lines (the bar and the head rarely hold a whole number);
  // closed, its two-line clamp stands as it is.
  const ref = useRef<HTMLDivElement>(null);
  const full = useVoice((s) => s.full);
  useLayoutEffect(() => {
    const fit = () => fitWholeLines(ref.current?.querySelector<HTMLElement>(".lm-line"));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open, full, empty]);
  return (
    <div ref={ref} className="lm-island" data-open={open ? "" : undefined} data-empty={empty ? "" : undefined} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {empty ? (
        <div className="lm-voice" data-compact="">
          <Seal small />
          <p className="lm-line lm-line--idle">{t("brand.name")}</p>
        </div>
      ) : (
        <VoiceBody compact />
      )}
    </div>
  );
}

// ---------- Corner ----------

export function Corner() {
  const ref = useRef<HTMLParagraphElement>(null);
  const full = useVoice((s) => s.full);
  const speaking = useVoice((s) => s.speaking);
  const away = useAway();
  const empty = useVoice((s) => !s.full && !s.you) || away;
  // the whole of it as the tooltip is read once, when she has said it: not on every word she adds
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || speaking) return;
    if (el.scrollHeight > el.clientHeight + 2) el.title = proseText(full);
    else el.removeAttribute("title");
  }, [full, speaking]);
  return <div className="lm-corner">{empty ? null : <VoiceBody clampRef={ref} />}</div>;
}
