// A talk by keys alone. Numbers choose cards, arrows go from one to the next or move what can be moved, Enter takes
// what is meant, Space stops her, Escape leaves the field. Any other letter begins to write: the person can always
// just say it. Only the talk's own keys are heard, never the window's: it may stand beside a page with keys of its own.

import { dirOf, getLocale } from "../locale/t";
import type { Talk } from "./play";

export interface Keyboard {
  field: { focus(): void; blur(): void; set(text: string): void };
  /** The keyboard goes on to the next card, or back to the one before it. */
  step(by: 1 | -1): void;
}

const DIGIT = /^[1-9]$/;
const WRITTEN = /^[\p{L}\p{N}$€£]$/u;

const isField = (e: Element | null) => !!e && (e.tagName === "INPUT" || e.tagName === "TEXTAREA");
const isButton = (e: Element | null) => !!e && e.tagName === "BUTTON";

/** What the arrows move, and what they mean there. Null: they go from card to card. */
type Moves = "scale" | "amount" | "day" | null;

export function onKey(e: KeyboardEvent, talk: Talk, { field, step }: Keyboard): void {
  const at = document.activeElement;
  const k = e.key;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const { view } = talk;
  if (k === "Tab" || k.startsWith("Arrow")) view.setState({ keys: true });
  // one press is one answer: a key that is still held takes nothing of what comes next
  if (e.repeat && (k === "Enter" || DIGIT.test(k)) && !isField(at)) return e.preventDefault();
  if (isField(at)) {
    if (k === "Escape") {
      e.preventDefault();
      if ((at as HTMLElement).dataset.field === "say") field.set("");
      field.blur();
    }
    return;
  }
  if (k === " ") {
    if (isButton(at)) return;
    e.preventDefault();
    return talk.hush();
  }
  // whoever put the talk up may close it with Escape, but not while it only means "enough"
  if (k === "Escape") {
    if (!talk.busy) return;
    e.stopPropagation();
    return talk.hush();
  }
  const kind = view.getState().hanging?.deck.answer ?? null;
  if (view.getState().at === "thinks" || !kind) {
    if (WRITTEN.test(k)) field.focus();
    return;
  }
  const moves: Moves = kind.as === "scale" || kind.as === "amount" || kind.as === "day" ? kind.as : null;
  if (DIGIT.test(k) && talk.number(Number(k))) return e.preventDefault();
  if (k.startsWith("Arrow")) {
    const forth = dirOf(getLocale()) === "rtl" ? "ArrowLeft" : "ArrowRight";
    const across = k === "ArrowLeft" || k === "ArrowRight";
    const by = across ? (k === forth ? 1 : -1) : k === "ArrowDown" ? 1 : -1;
    e.preventDefault();
    if (!moves) return step(by);
    // down is a week later on a calendar, and less of an amount
    return talk.nudge(moves !== "day" && !across ? (-by as 1 | -1) : by, moves === "day" && !across);
  }
  if ((k === "PageUp" || k === "PageDown") && moves) {
    e.preventDefault();
    return talk.nudge((k === "PageDown") === (moves === "day") ? 1 : -1, true);
  }
  if (k === "Enter") {
    if (isButton(at)) return;
    e.preventDefault();
    return talk.enter();
  }
  if (WRITTEN.test(k)) field.focus();
}
