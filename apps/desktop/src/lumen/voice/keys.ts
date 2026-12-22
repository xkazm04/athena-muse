// The hold-to-talk key (ADR 0096): the tone keeps it (`tone.hearing.hold_key`, as KeyboardEvent.code names
// it), Right Ctrl until the person changes it. Its name on screen goes through t().

import type { MessageKey } from "../locale/t";
import { t } from "../locale/t";
import { useMain } from "../../main/store";

export const DEFAULT_HOLD_KEY = "ControlRight";

const NAMED: Record<string, MessageKey> = {
  ControlRight: "voice.key.ControlRight",
  ControlLeft: "voice.key.ControlLeft",
  AltRight: "voice.key.AltRight",
  AltLeft: "voice.key.AltLeft",
  ShiftRight: "voice.key.ShiftRight",
  ShiftLeft: "voice.key.ShiftLeft",
  MetaRight: "voice.key.MetaRight",
  MetaLeft: "voice.key.MetaLeft",
  Space: "voice.key.Space",
};

/** The key's name as the person reads it: "Right Ctrl", "M", "F8". */
export function keyLabel(code: string): string {
  const named = NAMED[code];
  if (named) return t(named);
  const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(code);
  return m ? m[1]! : code;
}

/** The key the person holds to talk, as the tone keeps it. */
export function holdKey(): string {
  return useMain.getState().settings?.tone?.hearing?.hold_key || DEFAULT_HOLD_KEY;
}

/** A key that only modifies: held alone it types nothing, so holding it never takes a letter from a field. */
export function isModifier(code: string): boolean {
  return /^(Control|Alt|Shift|Meta)(Left|Right)$/.test(code);
}
