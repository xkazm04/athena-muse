// Where a page of hers opens, and what it wears when it does. Each look at a page has an address of its own, made of a
// ticket that opens once (src-tauri/src/pages.rs): two pages at one address would be one process, and one that loops
// would stop the other.

import type { PageShowBody } from "../../../lib/contract";
import { isTauri } from "../../../lib/windows";
import { motionStilled } from "../../../ui/look";
import { t } from "../../locale/t";
import type { MessageKey } from "../../locale/t";

/** The window's own colours by the names a page knows them by (src/athena/pages/frame/look.css). */
const WORN: Readonly<Record<string, string>> = {
  ground: "--lm-bg", "ground-2": "--lm-bg2", ink: "--lm-ink", "ink-2": "--lm-ink2", "ink-3": "--lm-ink3", faint: "--lm-ink4",
  surface: "--lm-wash", raised: "--lm-raised", well: "--lm-record-bg", pop: "--lm-bubble-tail",
  rule: "--lm-line", "rule-2": "--lm-line2", "rule-3": "--lm-line3",
  accent: "--lm-a1", "accent-2": "--lm-a2", glow: "--lm-a3", "on-accent": "--lm-on-a1",
  good: "--lm-good", warn: "--lm-warn", bad: "--lm-bad",
};

/** Larger letters make the page larger as a whole; it need not know. The factor is the stage's body
 *  letters at that step over the standard 14 pixels (--lm-fs-body: 14, 16, 18). */
export const LARGE = 16 / 14;
export const LARGEST = 18 / 14;
const SCALES: Readonly<Record<string, number>> = { large: LARGE, largest: LARGEST };
export const scaleNow = (): number => SCALES[document.documentElement.dataset.typeScale ?? ""] ?? 1;

/** Windows' WebView2 gives a protocol of ours an http address; elsewhere it keeps its own. In a browser (a test, the
 *  showcase) the server of the window brings the ticket to the service (scripts/stage.mjs). */
export function addressOf(ticket: string): string {
  if (!isTauri()) return `http://design.${ticket}.localhost:${window.location.port}/`;
  return /Windows/.test(navigator.userAgent) ? `http://design.${ticket}.localhost/` : `design://${ticket}/`;
}

/** The colours the person chose, as they stand on `at` now; "calm" where nothing is to move. */
export function dressOf(at: HTMLElement): Record<string, string> {
  const probe = document.createElement("span");
  probe.hidden = true;
  at.append(probe);
  const worn: Record<string, string> = {};
  for (const [name, token] of Object.entries(WORN)) {
    probe.style.color = "";
    probe.style.color = `var(${token})`;
    const colour = getComputedStyle(probe).color;
    if (colour) worn[name] = colour;
  }
  probe.remove();
  if (motionStilled()) worn.calm = "1";
  return worn;
}

/** What the frame says inside a page (bridge.js, `MARKS`). `{n}` and `{day}` stay in: the page puts them in. */
export const MARKS = [
  "drafted", "rests", "fromYou", "fromDraft", "fromFile", "fromElse", "open", "idea", "takeDay", "away", "done", "over", "late", "lateLong", "instead",
  "doneNext", "doneToday", "none", "which", "number", "time", "pick", "prev", "next", "dayField",
  "back", "print", "copy", "save", "nothing", "now",
  "overview", "places", "asks", "write", "writer", "noted", "yes", "no",
  "isNew", "isGone", "nowIs", "empty", "kept", "keptUntil",
  "aToZ", "zToA", "largest", "smallest", "latest", "earliest", "inOrder", "turned", "sorted", "ownOrder",
  "narrow", "widen", "contains", "from", "upTo", "span", "onward", "atMost", "andMore", "rowsOf",
  "ofAll", "showAll", "pages", "pageN", "pageBack", "pageOn", "rowsAt", "whatFits", "noMatch", "noneYet",
  "leftOver", "chosen", "chosenElse", "choose", "chooseAll", "chooseNone", "sumAll", "sumOf",
] as const;

/** The marks as the window's catalog says them, when the page speaks the window's language. */
export function marksFor(language: string): Record<string, string> | undefined {
  if (document.documentElement.lang !== language) return undefined;
  return Object.fromEntries(MARKS.map((name) => [name, t(`frame.page.${name}` as MessageKey, { n: "{n}", day: "{day}", other: "{other}" }).replace(/[\u2066-\u2069]/g, "")]));
}

export function showBody(at: HTMLElement, show: PageShowBody, version: number, language: string): PageShowBody {
  const words = marksFor(language);
  return { ...show, n: version, dress: dressOf(at), ...(words ? { words } : {}) };
}
