// The whole meeting by keys. Numbers choose cards, arrows go from one to the next, Enter takes what is meant
// (held down, it signs), Space stops her, B opens the blueprint, Escape closes it. Any other letter goes into
// the field: the person can always just begin to write.

import { dirOf, getLocale } from "../../locale/t";
import type { Meet } from "./meet";
import type { Opening } from "./opening";

export interface Keys {
  down(e: KeyboardEvent): void;
  up(e: KeyboardEvent): void;
  /** The window lost its focus: nothing is held any more. */
  gone(): void;
}

/** A word may begin with B: the blueprint waits this long for a second letter. */
const B_WAIT_MS = 230;
/** After it opened, a letter within this time still means that a word was begun. */
const B_WORD_MS = 700;

const DIGIT = /^[1-9]$/;
const LETTER = /^\p{L}$/u;
const WRITTEN = /^[\p{L}\p{N}$€£]$/u;

const active = () => document.activeElement as HTMLElement | null;
const isField = (e: HTMLElement | null) => !!e && (e.tagName === "INPUT" || e.tagName === "TEXTAREA" || e.isContentEditable);
/** What is held to sign: a key on it is a hand on it. */
const isHeld = (e: HTMLElement | null) => e?.dataset.hold !== undefined;
const isButton = (e: HTMLElement | null) => !!e && !isHeld(e) && (e.tagName === "BUTTON" || e.tagName === "A" || e.tagName === "SUMMARY");

export function createKeys(m: Meet, opening: Opening): Keys {
  let begunB: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;

  const blueprint = () => m.view.getState().blueprint;

  /** B, or a word that begins with it: then the field has the B already, and takes this letter, too. */
  function bee(e: KeyboardEvent): "blueprint" | "word" | null {
    const { field } = m.out.page;
    if (begunB && LETTER.test(e.key) && m.asks.waiting) {
      clearTimeout(begunB.timer);
      const { key } = begunB;
      begunB = null;
      if (blueprint()) m.walk.blueprint(false);
      field.set(key);
      field.focus();
      return "word";
    }
    if (e.key.toLowerCase() !== "b" || field.text() || m.asks.now?.kind === "name") return null;
    if (blueprint()) {
      m.walk.blueprint(false);
      return "blueprint";
    }
    const open = () => {
      m.walk.blueprint(true);
      const mine = begunB;
      setTimeout(() => {
        if (begunB === mine) begunB = null;
      }, B_WORD_MS);
    };
    begunB = { key: e.key, timer: setTimeout(open, m.asks.waiting ? B_WAIT_MS : 0) };
    return "blueprint";
  }

  function enter(e: KeyboardEvent): void {
    const q = m.asks.now;
    const at = active();
    if (!q || !m.asks.waiting) return;
    // the one that is being tried is kept with a second Enter
    const card = at?.closest<HTMLElement>("[data-card]")?.dataset.card;
    if (card !== undefined && q.tried?.() === card && q.enter) {
      e.preventDefault();
      return q.enter();
    }
    if (isButton(at)) return;
    if (q.enter) return q.enter();
    if (m.asks.open && q.suggested !== undefined) m.asks.answer({ kind: "pick", id: q.suggested, by: "hand" });
  }

  return {
    down(e) {
      const { field } = m.out.page;
      const at = active();
      const k = e.key;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      // one press is one answer: a key that is still held takes nothing of what comes next
      if (e.repeat && !isField(at) && (k === "Enter" || DIGIT.test(k))) return e.preventDefault();
      if (k === "Tab" || k.startsWith("Arrow")) m.view.setState({ keys: true });
      if (!opening.begun) {
        // the buttons at the top work before the meeting begins
        if ((k !== "Enter" && k !== " ") || isButton(at)) return;
        e.preventDefault();
        return opening.begin();
      }
      if (isField(at)) {
        if (k !== "Escape") return;
        if (at?.dataset.field === "say") field.set("");
        return at?.blur();
      }
      if (k === " ") {
        if (isButton(at)) return;
        e.preventDefault();
        if (isHeld(at)) return e.repeat ? undefined : m.seal.press(true);
        if (!e.repeat) m.mouth.cut();
        return;
      }
      if (k === "Escape") {
        if (blueprint()) return m.walk.blueprint(false);
        if (m.mouth.busy) m.mouth.cut();
        m.walk.hurry();
        return;
      }
      if (blueprint() && k === "Enter" && !isButton(at)) {
        e.preventDefault();
        return m.walk.blueprint(false);
      }
      const q = m.asks.now;
      if (k === "Enter" && q?.kind === "sign" && !isButton(at)) {
        e.preventDefault();
        // a key that is held since the step before signs nothing here
        return e.repeat ? undefined : m.seal.press(true);
      }
      const b = e.repeat ? null : bee(e);
      if (b === "blueprint") e.preventDefault();
      if (b) return;
      if (!q || !m.asks.waiting) return;
      if (blueprint()) {
        if (!LETTER.test(k)) return;
        m.walk.blueprint(false);
        return field.focus();
      }
      if (DIGIT.test(k) && m.asks.pressNth(Number(k))) return;
      if (k === "ArrowLeft" || k === "ArrowRight") {
        const by = (k === "ArrowRight") === (dirOf(getLocale()) === "ltr") ? 1 : -1;
        if (q.step_) {
          e.preventDefault();
          return q.step_(by);
        }
        return m.out.page.step(by);
      }
      if ((k === "ArrowUp" || k === "ArrowDown") && q.rise) {
        e.preventDefault();
        return q.rise(k === "ArrowDown" ? 1 : -1);
      }
      if (k === "Enter") return enter(e);
      if (WRITTEN.test(k)) field.focus();
    },
    up(e) {
      if (e.key === "Enter" || e.key === " ") m.seal.press(false);
    },
    gone() {
      m.seal.press(false, true);
    },
  };
}
