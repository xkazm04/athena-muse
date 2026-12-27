// Finding a project or a need by what the person types.

import type { SpaceSummary } from "./contract";

/** Words as a search compares them: no case, no accents or Arabic marks, and each Arabic letter's written
 *  variants as one (hamza carriers, ta marbuta, alef maqsura, the Persian yeh and kaf). */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}\u0640]/gu, "")
    .replace(/\u0671/g, "\u0627")
    .replace(/[\u0649\u06cc]/g, "\u064a")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u06a9/g, "\u0643")
    .toLowerCase();
}

/** What a search looks through, made once a project: an unchanged one stays the same object (ADR 0117). */
const searched = new WeakMap<SpaceSummary, string>();

/** Whether a project or a need holds every word of `query` in its name or brief; null when no word is asked. */
export function finder(query: string): ((s: SpaceSummary) => boolean) | null {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return (s) => {
    const text = searched.get(s) ?? fold(`${s.name} ${s.brief}`);
    searched.set(s, text);
    return words.every((w) => text.includes(w));
  };
}
