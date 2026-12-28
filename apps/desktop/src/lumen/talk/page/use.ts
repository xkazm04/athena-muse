import { useStore } from "zustand";
import type { TalkStore, TalkView } from "../view";

export const useTalk = <T,>(view: TalkStore, read: (v: TalkView) => T): T => useStore(view, read);

/** A button that is touched does not keep the keyboard: Space and Enter still belong to her afterwards. */
export const noFocus = (e: { preventDefault(): void }): void => e.preventDefault();
