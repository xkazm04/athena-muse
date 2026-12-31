// Lumen's one keyboard owner. Nothing else in the main window listens for these keys:
//   Escape  steps back one thing: the sheet, a popover, then a layer (L2 to L1 to L0), then pointing
//   B U D   a project's phases (Build-up, Use, Develop), after the stage's own handler has had them
//   C       asks other makers' models about the open question (consult/), where one is
//   /       focuses the question box. On a layout that is not Latin, B, U, D, C and / go by the key's place
//   Alt     held, points: Alt and click on the stage names a thing for the question (Dock)
//   the hold key (Right Ctrl until the tone says otherwise), held alone: hold to talk (voice/holdkey.ts);
//           Escape first cancels a hold, or closes what it said
// A key typed into a field belongs to the field; Escape there only leaves it.

import { useEffect } from "react";
import { typingIn } from "../../ui/keys";
import { pressConsult } from "../consult/store";
import { cancelHold } from "../voice/hold";
import { holdKeyBlur, holdKeyDown, holdKeyUp } from "../voice/holdkey";
import { closeKeys } from "./keys/store";
import { back, closePop, closeSheet, setPointing, usePoint, useSheet, useStageHooks } from "./state";
import type { Phase } from "./types";

const PHASE_KEYS: Record<string, Phase> = { b: "build", u: "use", d: "develop" };

/** Where B, U, D, C and / stand, for a layout whose keys type none of them. */
const BY_PLACE: Record<string, string> = { KeyB: "b", KeyU: "u", KeyD: "d", KeyC: "c", Slash: "/" };

/** A Latin letter or a sign: the person's own layout says which key it is (AZERTY, Dvorak). */
const LATIN = /[\p{Script=Latin}\p{P}\p{S}\p{N}\s]/u;

export interface KeyboardOwner {
  /** A phase key, on a project's stage; null where phases do not apply (the setup). */
  onPhase: ((phase: Phase) => void) | null;
  focusAsk: () => void;
}

/** What a key does; true when Lumen used it. Exported for tests of the keymap itself. */
export function handleKey(e: KeyboardEvent, owner: KeyboardOwner): boolean {
  // A hold to talk, or what it said, goes first: Escape ends it and nothing is sent.
  if (e.key === "Escape" && cancelHold()) return true;
  if (holdKeyDown(e)) return true;
  if (e.key === "Alt") {
    setPointing(true);
    return false;
  }
  if (typingIn(e.target)) {
    if (e.key === "Escape" && e.target instanceof HTMLElement) {
      // out of a field on the sheet or a popover, the focus stays on that layer
      const layer = e.target.closest<HTMLElement>("[data-lm-sheet], [data-lm-pop]");
      e.target.blur();
      layer?.focus({ preventScroll: true });
      return true;
    }
    return false;
  }
  if (e.key === "Escape") {
    if (useSheet.getState().open) closeSheet();
    else if (closeKeys()) {
      // the panel for a key closed
    }
    else if (closePop()) {
      // the popover closed
    } else if (back()) {
      // a layer back
    } else if (usePoint.getState().pointing) setPointing(false);
    else return false;
    return true;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return false;
  const own = useStageHooks.getState().key;
  if (own?.(e)) return true;
  const key = LATIN.test(e.key) ? e.key : (BY_PLACE[e.code] ?? e.key);
  const phase = PHASE_KEYS[key.toLowerCase()];
  if (phase && owner.onPhase) {
    owner.onPhase(phase);
    return true;
  }
  if (key.toLowerCase() === "c" && pressConsult()) return true;
  if (key === "/") {
    owner.focusAsk();
    return true;
  }
  return false;
}

export function useKeyboardOwner(owner: KeyboardOwner): void {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (handleKey(e, owner)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (holdKeyUp(e)) e.preventDefault();
      if (e.key === "Alt") setPointing(false);
    };
    const blur = () => {
      holdKeyBlur();
      setPointing(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [owner]);
}
