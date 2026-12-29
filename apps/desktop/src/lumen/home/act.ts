// What one press on Home answers about a record of a page (ADR 0188): the same act as on the page itself, so its Undo is
// the page's too, and what is done here is gone there.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { HomeAnswer } from "../../lib/contract";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import type { Thing } from "./model";
import { loadHome } from "./store";

/** So long it stands there with its Undo. */
export const STANDS_MS = 12_000;

export interface Acted {
  words: string;
  /** Takes it back; absent where nothing was changed. */
  undo?: { space: string; change: number };
}
export const useActed = create<{ acted: Acted | null; busy: boolean }>()(() => ({ acted: null, busy: false }));

let timer: ReturnType<typeof setTimeout> | undefined;
function say(acted: Acted): void {
  clearTimeout(timer);
  useActed.setState({ acted });
  timer = setTimeout(() => useActed.setState({ acted: null }), STANDS_MS);
}

export const answerWord = (answer: HomeAnswer): string => (answer.says === "choice" ? (answer.label ?? "") : t(`home.answer.${answer.says}`));

/** One at a time: a second press while the first is on its way is not a second act. */
async function through(work: () => Promise<Acted>): Promise<void> {
  if (useActed.getState().busy) return;
  useActed.setState({ busy: true });
  try {
    say(await work());
  } catch (e) {
    say({ words: refusal(e, t("frame.not_kept.other")) });
  } finally {
    await loadHome();
    useActed.setState({ busy: false });
  }
}

export const answerThing = (thing: Pick<Thing, "space_id" | "title">, answer: HomeAnswer): Promise<void> =>
  through(async () => {
    const words = t("home.did", { answer: answerWord(answer), name: thing.title });
    const { change } = await api.actOnPage(thing.space_id, { n: 0, says: words, put: [answer.row] });
    return { words, ...(change ? { undo: { space: thing.space_id, change } } : {}) };
  });

export const undoActed = (undo: NonNullable<Acted["undo"]>): Promise<void> =>
  through(async () => {
    await api.undoOnPage(undo.space, undo.change);
    return { words: t("frame.own.undone") };
  });

/** For tests. */
export function resetActed(): void {
  clearTimeout(timer);
  useActed.setState({ acted: null, busy: false });
}
