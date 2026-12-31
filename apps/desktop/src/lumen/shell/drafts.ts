// What the person typed and she did not get yet, by the place it was typed for: a project, or "" for the talk outside
// any. What is typed and not sent, and what was sent and never reached her. Both are kept for as long as the window is
// open, so no page that comes and goes, and no next sentence, takes them away.

import { create } from "zustand";
import { catchKey } from "./keys/store";

/** A sentence that never reached her. */
export interface Unsent {
  id: number;
  place: string;
  text: string;
}

export const useDrafts = create<{ texts: Readonly<Record<string, string>>; unsent: readonly Unsent[] }>()(() => ({ texts: {}, unsent: [] }));

let numbered = 0;

export function setDraft(place: string, next: string | ((now: string) => string)): void {
  const { texts } = useDrafts.getState();
  const text = typeof next === "string" ? next : next(texts[place] ?? "");
  // whichever way it came, a key stands in no draft: it goes into its own field (ADR NEXT-uk)
  useDrafts.setState({ texts: { ...texts, [place]: catchKey(text) ? "" : text } });
}

/** It never reached her: it goes back into the box, or waits over it when something else is written there. */
export function keepUnsent(place: string, text: string): void {
  const now = useDrafts.getState().texts[place] ?? "";
  if (catchKey(text)) return;
  if (!now.trim()) return setDraft(place, text);
  if (now.trim() !== text.trim()) useDrafts.setState(({ unsent }) => ({ unsent: [...unsent, { id: ++numbered, place, text }] }));
}

export function dropUnsent(id: number): void {
  useDrafts.setState(({ unsent }) => ({ unsent: unsent.filter((x) => x.id !== id) }));
}

/** The same words are on their way again, wherever that was pressed: they wait nowhere else. */
export function goesAgain(place: string, text: string): void {
  const { texts, unsent } = useDrafts.getState();
  if (texts[place]?.trim() === text.trim()) setDraft(place, "");
  if (unsent.some((x) => x.place === place && x.text === text)) useDrafts.setState({ unsent: unsent.filter((x) => x.place !== place || x.text !== text) });
}

/** For tests: nothing typed. */
export function resetDrafts(): void {
  useDrafts.setState({ texts: {}, unsent: [] });
}
