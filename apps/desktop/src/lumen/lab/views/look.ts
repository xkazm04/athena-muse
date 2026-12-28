// Which of the canvas's looks is on, for every design at once; kept in this browser. For the showing: later there is one.

import { create } from "zustand";

export const NAMES: readonly { id: string; words: string }[] = [
  { id: "branches", words: "Branches" },
  { id: "islands", words: "Islands" },
  { id: "pages", words: "Pages" },
];
const KEY = "athena.lab.look";
const kept = (): string => new URLSearchParams(window.location.search).get("look") ?? localStorage.getItem(KEY) ?? "";
export const useLook = create<{ look: string }>()(() => ({ look: NAMES.find((l) => l.id === kept())?.id ?? "branches" }));
export function wear(look: string): void {
  useLook.setState({ look });
  localStorage.setItem(KEY, look);
}
