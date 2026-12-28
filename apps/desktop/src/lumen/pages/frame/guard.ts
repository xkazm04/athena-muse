// What keeps the window's own while a page of hers is open: the keyboard, and the window itself when a file is let go in
// the wrong place. The frame has the same for its own side (src/athena/pages/frame/bridge.js).

import { typingIn } from "../../../ui/keys";

/** What the page heard is on its way for a moment after the frame lost the keyboard again: a letter that went astray, a press. */
const ON_ITS_WAY_MS = 300;
/** So long the keyboard may be at the page before the page's own side says that a hand pressed there. */
const HAND_MS = 1000;
/** A page that was busy says so late: so long the keyboard still goes to it then, if nothing was done out here. */
const LATE_MS = 5000;
/** No hand types faster than this, in letters a second. */
const LETTERS = 40;
/** So long after Tab the keyboard may go into the page. */
const TAB_MS = 300;

/** A file that is let go where nothing takes it would open in place of the window: Tauri leaves files to the page
 *  (`dragDropEnabled: false`), so the window says no itself. Whoever takes files says so first (`preventDefault`). */
export function keepWindow(): () => void {
  const files = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  const no = (e: DragEvent) => {
    if (e.defaultPrevented || !files(e)) return;
    e.preventDefault();
    if (e.type === "dragover" && e.dataTransfer) e.dataTransfer.dropEffect = "none";
  };
  window.addEventListener("dragover", no);
  window.addEventListener("drop", no);
  return () => {
    window.removeEventListener("dragover", no);
    window.removeEventListener("drop", no);
  };
}

/** Types a letter that went astray into the field it was meant for, where its cursor stands. */
export function typeInto(field: Element | null, key: string): boolean {
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || !field.isConnected || field.disabled || field.readOnly) return false;
  const at = field.selectionStart ?? field.value.length, to = field.selectionEnd ?? at;
  if (key === "Enter") return false; // sent by a letter that went astray: never
  if (key === "Backspace") field.setRangeText("", at === to ? Math.max(0, at - 1) : at, to, "end");
  else field.setRangeText(key, at, to, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

export interface Keyboard {
  /** The keyboard is at the page, and the window itself was not pressed on since it went there. The browser says of a press only
   *  that there was one somewhere: a press on Athena's own box must not count for the page. */
  hers: () => boolean;
  /** A letter the page's frame did not take, for where it was meant. */
  stray: (key: string) => void;
  /** A hand pressed on the page. Its side of the line says so, which her code cannot reach; the browser tells the window nothing
   *  of a mouse that goes over a page of another process. */
  pressed: () => void;
  /** The page may have the keyboard back: it had it before a card of the window's opened. */
  allow: () => void;
  end: () => void;
}

/**
 * For some seconds after a press inside it a page can pull the keyboard to itself. It gets it by a press on it or by Tab;
 * taken in any other way it goes back to where it was. `onYours` tells the page whose the keyboard is: true when it was
 * come to by Tab, false when the person is at something of the window's again.
 */
export function keepKeyboard(frame: HTMLIFrameElement, onYours: (yours: boolean) => void): Keyboard {
  let tabbed = -1e9, pressed = -1e9, came = -1e9, went = -1e9, hand = -1e9, taken = -1e9, waits = 0, letters: number[] = [], blurred = false, there = false, last: Element | null = null;
  const now = () => performance.now();
  const key = (e: KeyboardEvent) => {
    taken = -1e9;
    if (e.key === "Tab" || e.key === "F6") tabbed = now();
  };
  /** The keyboard is in the frame. `activeElement` alone does not say so: it goes on naming the window's own field when the page
   *  took the keyboard, or was pressed on, while that field had it. That the window lost it and this document has it, does. */
  const atPage = () => there || document.activeElement === frame;
  const arrived = () => {
    if (there || !(blurred && document.hasFocus()) && document.activeElement !== frame) return;
    there = true;
    came = now();
  };
  const left = () => {
    if (atPage()) went = now();
    there = blurred = false;
  };
  const press = () => {
    pressed = now();
    taken = -1e9;
    if (atPage()) {
      frame.blur(); // also where what was pressed leaves the keyboard where it is
      window.focus();
    }
    left();
  };
  const focus = (e: FocusEvent) => {
    if (!(e.target instanceof Element) || e.target === frame) return;
    last = e.target;
    onYours(false);
  };
  const back = () => {
    if (document.activeElement !== frame) return;
    taken = now();
    frame.blur(); // whether it came back is for the window's own `focus` to say: the browser does not always do it
    if (last?.isConnected && last instanceof HTMLElement) last.focus({ preventScroll: true });
  };
  const blur = () => {
    blurred = true;
    // the window hears that it lost the keyboard before the frame counts as having it
    const look = () => {
      arrived();
      if (document.activeElement !== frame || now() - tabbed > TAB_MS) return;
      hand = now();
      onYours(true);
    };
    look();
    setTimeout(look, 0);
    // until then a letter that lands there comes back by itself, and the keyboard with it
    clearTimeout(waits);
    waits = window.setTimeout(() => {
      if (came - hand > HAND_MS) back();
    }, HAND_MS);
  };
  window.addEventListener("keydown", key, true);
  window.addEventListener("pointerdown", press, true);
  window.addEventListener("focusin", focus, true);
  window.addEventListener("focus", left);
  window.addEventListener("blur", blur);
  arrived();
  if (document.activeElement && document.activeElement !== frame) last = document.activeElement;
  const lately = () => atPage() || now() - went < ON_ITS_WAY_MS;
  const hers = () => (arrived(), came > pressed && lately());
  return {
    hers,
    stray: (k) => {
      const at = now();
      letters = letters.filter((t) => at - t < 1000);
      if (letters.length >= LETTERS || !lately() || !(navigator.userActivation?.isActive ?? false)) return;
      letters.push(at);
      if (typingIn(last)) typeInto(last, k);
      back();
    },
    pressed: () => {
      hand = now();
      if (hand - taken < LATE_MS) frame.focus({ preventScroll: true });
      taken = -1e9;
    },
    allow: () => {
      tabbed = now();
    },
    end: () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("focusin", focus, true);
      window.removeEventListener("focus", left);
      window.removeEventListener("blur", blur);
      clearTimeout(waits);
    },
  };
}
