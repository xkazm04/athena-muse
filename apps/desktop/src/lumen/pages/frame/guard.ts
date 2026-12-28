// What keeps the window's own while a page of hers is open: the keyboard, and the window itself when a file is let go in
// the wrong place. The frame has the same for its own side (src/athena/pages/frame/bridge.js).

import { typingIn } from "../../../ui/keys";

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
  /** A letter the page's frame did not take, for where it was meant. */
  stray: (key: string) => void;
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
  let tabbed = -1e9, over = false, last: Element | null = null;
  const now = () => performance.now();
  const key = (e: KeyboardEvent) => {
    if (e.key === "Tab" || e.key === "F6") tabbed = now();
  };
  const enter = () => (over = true);
  const leave = () => (over = false);
  const focus = (e: FocusEvent) => {
    if (!(e.target instanceof Element) || e.target === frame) return;
    last = e.target;
    onYours(false);
  };
  const back = (whatever = false) => {
    if (document.activeElement !== frame) return;
    if (now() - tabbed <= TAB_MS) return onYours(true);
    if (over && !whatever) return; // the page says itself when a letter comes to it without a press
    frame.blur();
    if (last?.isConnected && last instanceof HTMLElement) last.focus({ preventScroll: true });
  };
  const blur = () => {
    back();
    setTimeout(back, 0, false);
  };
  window.addEventListener("keydown", key, true);
  window.addEventListener("focusin", focus, true);
  window.addEventListener("blur", blur);
  frame.addEventListener("pointerenter", enter);
  frame.addEventListener("pointerleave", leave);
  if (document.activeElement && document.activeElement !== frame) last = document.activeElement;
  return {
    stray: (k) => {
      if (typingIn(last)) typeInto(last, k);
      back(true);
    },
    allow: () => {
      tabbed = now();
    },
    end: () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("focusin", focus, true);
      window.removeEventListener("blur", blur);
      frame.removeEventListener("pointerenter", enter);
      frame.removeEventListener("pointerleave", leave);
    },
  };
}
