// The hold key in Lumen's one keymap (shell/keys.ts, ADR 0096). Held alone for a moment it opens the
// microphone; let go, what was said is written down. Pressed with another key it is a shortcut, not talking:
// a hold not yet begun is dropped, one already listening is cancelled. While hearing is off the key does
// nothing at all, so a person who never talks to her keeps Right Ctrl as it was.

import { typingIn } from "../../ui/keys";
import { beginHold, cancelHold, finishHold, useHear } from "./hold";
import { holdKey, isModifier } from "./keys";

/** How long the key is held alone before the microphone opens: a shortcut is quicker than this. */
export const ARM_MS = 150;

let down = false;
let armed: ReturnType<typeof setTimeout> | null = null;

function disarm(): void {
  if (armed) clearTimeout(armed);
  armed = null;
}

/** A key went down; true when it was the hold key and the keymap should take nothing else from it. */
export function holdKeyDown(e: KeyboardEvent): boolean {
  const code = holdKey();
  if (e.code === code) {
    // A key that types (a letter) is never a hold while the person writes in a field.
    if (!isModifier(code) && !/^F\d+$/.test(code) && typingIn(e.target)) return false;
    if (e.repeat || down) return !isModifier(code);
    down = true;
    disarm();
    armed = setTimeout(() => {
      armed = null;
      if (down) void beginHold("key");
    }, ARM_MS);
    return !isModifier(code);
  }
  if (down) {
    // Another key with the hold key: a shortcut.
    disarm();
    down = false;
    if (useHear.getState().via === "key") cancelHold();
  }
  return false;
}

/** A key came up; true when it ended a hold. */
export function holdKeyUp(e: KeyboardEvent): boolean {
  if (e.code !== holdKey() || !down) return false;
  down = false;
  if (armed) {
    disarm();
    return false;
  }
  if (useHear.getState().via !== "key") return false;
  void finishHold();
  return true;
}

/** The window lost the keyboard: a key held by it will never come up here, so its hold ends unsent. */
export function holdKeyBlur(): void {
  disarm();
  if (down && useHear.getState().via === "key") cancelHold();
  down = false;
}

export function resetHoldKey(): void {
  disarm();
  down = false;
}
