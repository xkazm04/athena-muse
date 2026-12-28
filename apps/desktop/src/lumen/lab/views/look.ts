// Which look the canvas wears: the one in `map/looks`. While somebody tries them out all of them can be put on, for every
// design at once and kept in this browser: in the try-out's window (scripts/lab_try.mjs), or with `look=` in the address.

import { create } from "zustand";
import { LOOK, LOOKS } from "../map/looks";

const KEY = "athena.lab.look";
const named = new URLSearchParams(window.location.search).get("look");
export const TRYING = !!named || !!import.meta.env.VITE_ATHENA_SHOWCASE;
const kept = (): string => (TRYING ? (named ?? localStorage.getItem(KEY) ?? LOOK) : LOOK);
export const useLook = create<{ look: string }>()(() => ({ look: LOOKS.find((l) => l.id === kept())?.id ?? LOOK }));
export function wear(look: string): void {
  useLook.setState({ look });
  localStorage.setItem(KEY, look);
}
