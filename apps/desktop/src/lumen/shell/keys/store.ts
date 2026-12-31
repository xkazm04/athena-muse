// The small panel over the question box in which a key is added, seen or removed (ADR 0223): one calm step at a
// time, for the three commands and for Athena, who can open the field and nothing more. No key is ever in this
// store: one goes from its field to the daemon, and what the daemon answers has none in it.

import { create } from "zustand";
import * as api from "../../../lib/api";
import type { KeyKind, KeyList, KeyOwner, KeyRef, KeyRow, KeyTried } from "../../../lib/contract";
import { reasonOf } from "../../../main/store";
import { keyIn } from "./shape";

export type Step =
  | { at: "pick"; kind?: KeyKind }
  /** `why`: it stood in the question box, or Athena asked for it. */
  | { at: "field"; ref: KeyRef; why?: "caught" | "hers"; problem?: string }
  | { at: "asking"; ref: KeyRef }
  | { at: "told"; tried: KeyTried }
  | { at: "view" }
  | { at: "choose"; rows: KeyRow[] }
  | { at: "sure"; row: KeyRow; problem?: string }
  | { at: "gone"; ref: KeyRef };

export const useKeys = create<{ step: Step | null; list: KeyList | null; problem: string }>()(() => ({ step: null, list: null, problem: "" }));

const put = (step: Step | null) => useKeys.setState({ step });
/** Counts the openings, so an answer that comes after the panel closed or turned to something else changes nothing. */
let sitting = 0;

/** A key that was caught on its way, until its field stands: taken once, and then nowhere but in the field. */
let caught = "";
export function takeCaught(): string {
  const key = caught;
  caught = "";
  return key;
}

async function read(): Promise<KeyList | null> {
  try {
    const list = await api.keys();
    useKeys.setState({ list, problem: "" });
    return list;
  } catch (e) {
    useKeys.setState({ problem: reasonOf(e) });
    return null;
  }
}

function open(step: Step | null): number {
  sitting += 1;
  useKeys.setState({ step, problem: "" });
  return sitting;
}

/** Puts the panel away. The daemon forgets a key it holds for a yes, and tells Athena when the field was hers. */
export function closeKeys(): boolean {
  const { step } = useKeys.getState();
  caught = "";
  if (!step) return false;
  open(null);
  if (step.at !== "view" && step.at !== "choose" && step.at !== "sure" && step.at !== "gone") void api.closeKeys().catch(() => undefined);
  return true;
}

/** `/key-add`, and wherever a key is missed: the field, or first whose and what for. */
export function addKey(provider?: KeyOwner, kind?: KeyKind): void {
  // Meta has no cost report, and on Leonardo's key pictures are drawn and nothing else
  const which = (p: KeyOwner): KeyKind => (p === "leonardo" ? "drawing" : p === "meta" || kind === "drawing" ? "model" : (kind ?? "model"));
  open(provider ? { at: "field", ref: { provider, kind: which(provider) } } : { at: "pick", kind });
  void read();
}

/** Words on their way to her or into a box of hers: true when a key stands in them. It goes into its own field then,
 *  and the words go nowhere. */
export function catchKey(text: string): boolean {
  const found = keyIn(text);
  if (!found) return false;
  caught = found.key;
  open({ at: "field", ref: found.ref, why: "caught" });
  void read();
  return true;
}

export async function viewKeys(): Promise<void> {
  const mine = open({ at: "view" });
  await read();
  if (mine !== sitting) return;
}

/** What Athena keeps herself, and so can remove. */
export const removable = (row: KeyRow): boolean => row.source !== "absent" && row.source !== "env";

/** `/key-remove`: which one, unless that is said or there is only one. */
export async function dropKey(provider?: KeyOwner, kind?: KeyKind): Promise<void> {
  useKeys.setState({ list: null });
  const mine = open({ at: "choose", rows: [] });
  const list = await read();
  if (mine !== sitting || !list) return;
  const rows = list.keys.filter((r) => r.source !== "absent" && (!provider || r.provider === provider) && (!kind || r.kind === kind));
  put(rows.length === 1 ? { at: "sure", row: rows[0]! } : { at: "choose", rows });
}

export const askSure = (row: KeyRow): void => put({ at: "sure", row });

export async function removeKey(row: KeyRow): Promise<void> {
  const mine = sitting;
  try {
    const list = await api.removeKey(row);
    if (mine === sitting) useKeys.setState({ list, step: { at: "gone", ref: row } });
  } catch (e) {
    if (mine === sitting) put({ at: "sure", row, problem: reasonOf(e) });
  }
}

/** The key goes to its provider for the check. Called with what the field held, which is empty by now. */
export async function tryKey(ref: KeyRef, key: string): Promise<void> {
  const mine = sitting;
  put({ at: "asking", ref });
  try {
    const tried = await api.tryKey(ref, key);
    if (tried.kept) await read();
    if (mine === sitting) put({ at: "told", tried });
  } catch (e) {
    if (mine === sitting) put({ at: "field", ref, problem: reasonOf(e) });
  }
}

/** "Keep it anyway", for one that nobody could check. */
export async function keepKey(tried: KeyTried): Promise<void> {
  const mine = sitting;
  try {
    const kept = await api.keepKey(tried.held ?? "");
    if (mine === sitting) put({ at: "told", tried: kept });
  } catch (e) {
    if (mine === sitting) put({ at: "field", ref: tried, problem: reasonOf(e) });
  }
}

/** A `keys` event: Athena may have asked for one. What the person has open already stays. */
export async function keysMoved(): Promise<void> {
  const list = await read();
  if (list?.asked && !useKeys.getState().step) open({ at: "field", ref: list.asked, why: "hers" });
}

/** For tests. */
export function resetKeys(): void {
  caught = "";
  sitting += 1;
  useKeys.setState({ step: null, list: null, problem: "" });
}
