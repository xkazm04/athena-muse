// Which of the ways to sign is looked at (registry.ts). Only where the app is developed can another one than the first be
// chosen; the choice is kept in this window's storage.

import { create } from "zustand";
import { localKey } from "../../../../lib/local";
import { type Variant, VARIANTS } from "./registry";

export const COMPARES = import.meta.env.DEV && import.meta.env.MODE !== "test";
export const KEY = localKey("meeting.sign.try");

function read(): string {
  if (!COMPARES) return "";
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return ""; // storage may be blocked
  }
}
const usePicked = create<{ id: string }>()(() => ({ id: read() }));

export function useVariant(): Variant {
  const id = usePicked((s) => s.id);
  return VARIANTS.find((v) => v.id === id) ?? VARIANTS[0];
}

export function choose(id: Variant["id"]): void {
  usePicked.setState({ id });
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // it is chosen for as long as the window is there
  }
}
