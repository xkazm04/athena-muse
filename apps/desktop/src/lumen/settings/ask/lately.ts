// What was changed lately (ADR NEXT-sp). The daemon does not keep when a setting changed, so this window notices it: it
// remembers how everything stood when it was last looked at, and tells what stands otherwise now, whoever changed it.
// Kept on this computer; how a thing stands is kept as its value, never a key or a word of a person's.

import { useEffect } from "react";
import { create } from "zustand";
import { localKey } from "../../../lib/local";
import type { Control } from "./model";

export interface Change {
  id: string;
  /** How it stood before. */
  from: string;
  at: number;
}
export interface Kept {
  seen: Record<string, string>;
  changes: Change[];
}

const KEY = "athena.lumen.settings.seen";
/** So long a change is told, and so many of them. */
export const LATELY_MS = 14 * 86_400_000;
export const LATELY_MAX = 12;

/** What is only told as "changed": their values hold what a person wrote, or where something lies. */
const UNSAID = new Set(["name", "folder"]);
const mark = (c: Control): string | null => (c.raw === null ? null : UNSAID.has(c.id) ? digest(c.raw) : c.raw);
/** Not the words themselves, only whether they are the same. */
function digest(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i);
  return `#${(h >>> 0).toString(36)}`;
}

/** What is kept after a look at how everything stands now; the same object when nothing is new. */
export function noticed(kept: Kept, all: readonly Control[], now: number): Kept {
  const seen = { ...kept.seen };
  let changes = kept.changes.filter((c) => now - c.at < LATELY_MS);
  let news = changes.length !== kept.changes.length;
  if (!news) changes = kept.changes; // the same ones: who shows them is not drawn again for what was only seen
  for (const c of all) {
    const is = mark(c);
    if (is === null || seen[c.id] === is) continue;
    const before = seen[c.id];
    seen[c.id] = is;
    news = true;
    if (before === undefined) continue; // seen for the first time: that is no change
    const known = changes.find((x) => x.id === c.id);
    if (known) changes = changes.filter((x) => x.id !== c.id);
    const from = known?.from ?? before;
    if (from !== is) changes = [{ id: c.id, from, at: now }, ...changes].slice(0, LATELY_MAX);
  }
  return news ? { seen, changes } : kept;
}

function read(): Kept {
  try {
    const v = JSON.parse(window.localStorage.getItem(localKey(KEY)) ?? "null") as Kept | null;
    if (v && typeof v.seen === "object" && Array.isArray(v.changes)) return v;
  } catch {
    // unreadable: it begins anew
  }
  return { seen: {}, changes: [] };
}

export const useKeptSettings = create<Kept>()(() => read());

/** Looks whether something changed, and gives what did, the newest first. */
export function useLately(all: readonly Control[]): readonly Change[] {
  useEffect(() => {
    const kept = useKeptSettings.getState();
    const next = noticed(kept, all, Date.now());
    if (next === kept) return;
    useKeptSettings.setState(next);
    try {
      window.localStorage.setItem(localKey(KEY), JSON.stringify(next));
    } catch {
      // it is known while the window is open
    }
  }, [all]);
  return useKeptSettings((s) => s.changes);
}
