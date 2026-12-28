// What the person typed and did not send yet, by the place it was typed for: a project, or "" for the talk outside
// any. It is kept for as long as the window is open, so no page that comes and goes takes it with it.

import { create } from "zustand";

export const useDrafts = create<{ texts: Readonly<Record<string, string>> }>()(() => ({ texts: {} }));

export function setDraft(place: string, next: string | ((now: string) => string)): void {
  useDrafts.setState(({ texts }) => ({ texts: { ...texts, [place]: typeof next === "string" ? next : next(texts[place] ?? "") } }));
}

/** For tests: nothing typed. */
export function resetDrafts(): void {
  useDrafts.setState({ texts: {} });
}
