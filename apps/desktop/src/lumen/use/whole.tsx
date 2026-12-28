// Lines that do not fit step aside whole (docs/features/lumen.md, "Lines that do not fit"). At L0 a panel
// shows the lines that fit, never one cut mid-line, and a quiet "N more" that opens it at L1, where every
// line reads. It measures what it holds at the size it is given, so it holds in every density, size and
// language. What steps aside is marked in the markup:
//   data-line        a line: steps aside whole, the last first, and is counted
//   data-line-mark   a mark between lines (today): steps aside when no line stands after it
//   data-line-group  a group with its head: steps aside when none of its lines stands
//   data-line-head   a table's head: gives way before its last line, so a line always comes first
//   data-line-first  words after the lines ("4 more not drawn."): give way once any line does
//   data-line-tool   what sorts the lines: gives way before any of them
//   data-line-names  what the lines are called: stands in their place, and the count's, when none of them does
// A ledger's sum is never marked: it is the last to give way.

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { t } from "../locale/t";
import { focusPanel, useLayers } from "../shell/state";
import "./whole.css";

const ASIDE = "data-aside";
const aside = (e: Element, on: boolean) => (on ? e.setAttribute(ASIDE, "") : e.removeAttribute(ASIDE));
const stands = (e: Element) => !e.hasAttribute(ASIDE);

/** Every line back in its place, the "N more" set aside. */
function restore(el: HTMLElement, more: HTMLElement | null): number {
  for (const k of el.querySelectorAll(`[${ASIDE}]`)) aside(k, false);
  for (const n of el.querySelectorAll("[data-line-names]")) aside(n, true);
  if (more) aside(more, true);
  return 0;
}

/**
 * Steps lines aside, the last first, until what `el` holds fits in it and in the panel body around it;
 * the number of lines set aside. `more` is the "N more", standing while any line is aside.
 */
export function stepAside(el: HTMLElement, more: HTMLElement | null): number {
  restore(el, more);
  const body = el.closest<HTMLElement>(".lm-pb");
  const over = () => el.scrollHeight > el.clientHeight + 1 || (!!body && body !== el && body.scrollHeight > body.clientHeight + 1);
  const lines = [...el.querySelectorAll<HTMLElement>("[data-line]")];
  if (!lines.length || !over()) return 0;
  for (const w of el.querySelectorAll("[data-line-tool]")) aside(w, true);
  if (!over()) return 0;
  if (more) aside(more, false);
  for (const w of el.querySelectorAll("[data-line-first]")) aside(w, true);
  const head = el.querySelector("[data-line-head]");
  const marks = [...el.querySelectorAll("[data-line-mark]")];
  const groups = [...el.querySelectorAll("[data-line-group]")];
  // a group's head goes with its last line, and a mark with the last line after it, at once: what they
  // free counts before the next line is set aside. Each stands while this many lines do:
  const n = lines.length;
  const needs = (first: number) => (first < 0 ? Infinity : first + 1);
  const among = [
    ...marks.map((m) => [m, needs(lines.findIndex((l) => m.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING))] as const),
    ...groups.map((g) => [g, needs(lines.findIndex((l) => g.contains(l)))] as const),
  ];
  let gone = 0;
  const put = (k: number) => {
    for (let i = n - Math.max(gone, k); i < n - Math.min(gone, k); i++) aside(lines[i]!, k > gone);
    for (const [e, least] of among) aside(e, n - k < least);
    gone = k;
  };
  const fits = (k: number) => {
    put(k);
    return !over();
  };
  // How many go is looked for in steps that double, then between the last two: the page is laid out a few times
  // for a list of hundreds, not once for each of its lines.
  let [low, high] = [0, 0];
  for (let k = 1; k < n && !high; k = Math.min(2 * k, Math.max(k + 1, n - 1))) {
    if (fits(k)) high = k;
    else low = k;
  }
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  // a label and its figure read without their heads, so a narrow table's head gives way before its last
  // row; a wider table's rows never stand without it, and its last row goes with it (UI night, critic:
  // "Speaking with a tutor 90 2 45", no way to tell minutes from sessions)
  const headless = !!head && head.querySelectorAll("th").length <= 2;
  if (high) put(high);
  else {
    if (headless) aside(head, true);
    if (!headless || n === 1 || over()) put(n);
    if (gone === n && head) aside(head, true);
  }
  // no room for one of them: their names say what the part holds, where "3 more" said only how many (the
  // first page after the meeting: three inns, and nothing to be seen of them)
  const names = el.querySelector("[data-line-names]");
  if (names && !lines.some(stands)) {
    if (more) aside(more, true);
    aside(names, false);
    if (over()) {
      aside(names, true);
      if (more) aside(more, false);
    }
  }
  return gone;
}

/**
 * The lines in the element `ref` is given step aside whole when they do not fit at L0, and the count opens
 * the panel. Opened (L1), every line stands and the body scrolls: an opened part shows everything (UI
 * night: "9 more" in an opened list beside an empty third). With no panel to open, every line stands. `more` goes after the
 * lines, inside that element; `inline`, it is set in a line that stands (a ledger's foot), takes no room
 * of its own and is drawn only while a line is aside. `key` is what is drawn: when it changes the lines
 * are measured again.
 */
export function useWhole<T extends HTMLElement>(panelId: string | undefined, key: unknown, inline = false): { ref: RefObject<T>; more: ReactNode } {
  const ref = useRef<T>(null);
  const tail = useRef<HTMLButtonElement>(null);
  const focused = useLayers((s) => !!panelId && s.focused === panelId);
  const all = !panelId || focused;
  const [gone, setGone] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const counted = inline ? null : tail.current;
    const fit = () => setGone(all ? restore(el, counted) : stepAside(el, counted));
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const body = el.closest(".lm-pb");
    if (body) ro.observe(body);
    return () => ro.disconnect();
  }, [all, focused, key, inline]);
  const more = panelId && (!inline || gone > 0) ? (
    <button
      ref={tail}
      type="button"
      className="lm-whole-more"
      data-whole-more={inline ? "inline" : ""}
      title={t("gaps.whole.more.title")}
      onClick={(e) => {
        e.stopPropagation();
        focusPanel(panelId, e.currentTarget.closest(".lm-panel")?.getBoundingClientRect() ?? null);
      }}
    >
      {t("gaps.whole.more", { n: gone })}
    </button>
  ) : null;
  return { ref, more };
}
