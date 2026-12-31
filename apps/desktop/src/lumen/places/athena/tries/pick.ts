// Which of the ways to show a part of the page is looked at (registry.ts). Only where the app is developed can another one
// than the first be chosen; the choice is kept in this window's storage.

import { create } from "zustand";
import { localKey } from "../../../../lib/local";
import type { AthenaIn } from "../../../../main/route";
import { type Lead, LEADS } from "../lines/registry";
import { type Try, TRIES } from "./registry";

export const COMPARES = import.meta.env.DEV && import.meta.env.MODE !== "test";
const KEY = localKey("athena.page.tries");

/** `lead`: the way into the four. */
type Tried = Partial<Record<AthenaIn | "lead", string>>;
function read(): Tried {
  if (!COMPARES) return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Tried;
  } catch {
    return {}; // storage may be blocked
  }
}
const useStore = create<Tried>()(read);
export const useTried = (): Tried => useStore();
export const tryOf = (place: AthenaIn, tried: Tried): Try => TRIES[place].find((x) => x.id === tried[place]) ?? TRIES[place][0]!;
export const leadOf = (tried: Tried): Lead => LEADS.find((x) => x.id === tried.lead) ?? LEADS[0]!;

export function choose(place: AthenaIn | "lead", id: string): void {
  useStore.setState({ [place]: id });
  try {
    localStorage.setItem(KEY, JSON.stringify(useStore.getState()));
  } catch {
    // it is chosen for as long as the window is there
  }
}
