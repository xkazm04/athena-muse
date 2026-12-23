// The starting screen speaks before the service has said which language the person reads, so the window
// keeps the last one in its own storage, under the key Lumen's preferences already use.

import { useLayoutEffect } from "react";
import { localKey } from "../../lib/local";
import { applyLocale, isLocale, setLocale } from "../locale/t";
import { PREF_KEYS, readLocalPrefs } from "../prefs";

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
