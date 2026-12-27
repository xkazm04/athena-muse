// The starting screen stands before the service has said which language the person reads and which light they
// chose, so the window keeps the last ones in its own storage, under the keys Lumen's preferences already use.

import { useLayoutEffect } from "react";
import type { Look } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { applyLocale, isLocale, setLocale } from "../locale/t";
import { keepHer, keepLight, PREF_KEYS, readLocalPrefs } from "../prefs";

export function useKeptLocale(fromSettings: unknown): void {
  useLayoutEffect(() => {
    const kept = readLocalPrefs().locale;
    if (!kept) return;
    setLocale(kept);
    applyLocale(kept);
  }, []);

  useLayoutEffect(() => {
    if (!isLocale(fromSettings)) return;
    try {
      window.localStorage.setItem(localKey(PREF_KEYS.locale), fromSettings);
    } catch {
      // storage blocked: the next start is in English until the service answers
    }
  }, [fromSettings]);
}

/** Whichever way it was chosen: here, in the first meeting, or in another window. */
export function useKeptLook(look: Look | undefined): void {
  const palette = look?.palette;
  const by = look?.light_by;
  const form = look?.form;
  const accent = look?.accent ?? "own";
  useLayoutEffect(() => {
    if (palette && by) keepLight(palette, by);
  }, [palette, by]);
  useLayoutEffect(() => {
    if (form) keepHer(form, accent);
  }, [form, accent]);
}
