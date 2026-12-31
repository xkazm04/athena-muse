// The shell's small stores: the layers (L0, L1, L2), the trusted frame's sheet, pointing, the open
// popover, and what the stage on screen handed the shell (its prompts and its ask, key and back
// handlers). One main window, so each is one module-level store; `resetShell()` starts tests clean.

import type { ReactNode } from "react";
import { create } from "zustand";
import { resetDrafts } from "./drafts";
import { resetKeys } from "./keys/store";
import type { AskHandler, BackHandler, HeardHandler, KeyHandler, PointedRef, Prompt, SheetRun, SignItem } from "./types";

// ---------- layers ----------

export interface Drilled {
  title: string;
  body: ReactNode;
}

interface LayersState {
  /** The panel that took the stage (L1); null at the overview (L0). */
  focused: string | null;
  /** The record opened behind it (L2). */
  record: Drilled | null;
  /** Where the focused panel stood at L0, for the glide back (frame px). */
  slot: DOMRect | null;
  /** The panel it took the stage from, its neighbour; null when it opened from the overview. */
  after: string | null;
  /** Blueprint mode: how each panel was put together. */
  blueprint: boolean;
}

export const useLayers = create<LayersState>()(() => ({ focused: null, record: null, slot: null, after: null, blueprint: false }));

let backHandler: BackHandler | null = null;
export function setBackHandler(fn: BackHandler | null): void {
  backHandler = fn;
}

/** L1: a panel takes the stage. A reply that has finished steps aside at once (voice.ts). */
export function focusPanel(id: string, slot: DOMRect | null = null): void {
  const s = useLayers.getState();
  if (s.focused === id) return;
  useLayers.setState({ focused: id, record: null, slot, after: s.focused });
}

export function unfocus(): void {
  useLayers.setState({ focused: null, record: null });
}

/** L2: the record behind a claim, in the focused panel's column. `from` focuses that panel first. */
export function drill(title: string, body: ReactNode, from?: string): void {
  if (from) focusPanel(from);
  if (!useLayers.getState().focused) return;
  useLayers.setState({ record: { title, body } });
}

/** One layer back: L2 to L1, then the stage's own layer inside the panel, then L1 to L0. False at L0. */
export function back(): boolean {
  const s = useLayers.getState();
  if (s.record) {
    useLayers.setState({ record: null });
    return true;
  }
  if (!s.focused) return false;
  if (backHandler?.(s.focused) === true) return true;
  unfocus();
  return true;
}

export function setBlueprint(on: boolean): void {
  useLayers.setState({ blueprint: on });
}

// ---------- the trusted frame ----------

interface SheetState {
  open: boolean;
  /** It is read and signed in the bar's list (Signs.tsx). */
  beside: boolean;
  /** The item shown: a card's id or a track's SignItem id; null shows the first waiting. */
  at: string | null;
  /** Items a track holds for a signature (cards come from the store's `waiting`). */
  local: SignItem[];
  /** What each signed item said, by id, with the time it was signed. */
  receipts: Record<string, { at: string; words: string; declined?: boolean }>;
  /** Bumped when something new waits, so the dock's card pulses. */
  pulse: number;
  /** Decisions under way, refused or just made, by id. */
  runs: Record<string, SheetRun>;
  /** What the person typed over an item's words, by id, with the words it was typed over. */
  edits: Record<string, { base: string; text: string }>;
}

export const useSheet = create<SheetState>()(() => ({ open: false, beside: false, at: null, local: [], receipts: {}, pulse: 0, runs: {}, edits: {} }));

export function openSheet(id?: string): void {
  useSheet.setState({ open: true, at: id ?? useSheet.getState().at });
}

/** Closes the sheet. What it showed of a finished decision goes; a running or refused one stays. */
export function closeSheet(): void {
  const runs = Object.entries(useSheet.getState().runs).filter(([, r]) => r.status === "running" || r.status === "refused");
  useSheet.setState({ open: false, runs: Object.fromEntries(runs) });
}

export function setRun(id: string, run: SheetRun): void {
  useSheet.setState({ runs: { ...useSheet.getState().runs, [id]: run } });
}

/** Changes a run that is still kept; one that is gone stays gone. */
export function patchRun(id: string, patch: Partial<SheetRun>): void {
  const run = useSheet.getState().runs[id];
  if (run) setRun(id, { ...run, ...patch });
}

/** Keeps what the person typed over `base`; the same words as `base` are no edit. */
export function setEdit(id: string, base: string, text: string): void {
  const edits = { ...useSheet.getState().edits };
  if (text === base) delete edits[id];
  else edits[id] = { base, text };
  useSheet.setState({ edits });
}

/** A track holds something for a signature; the same id replaces what it held. */
export function sign(item: SignItem): void {
  const s = useSheet.getState();
  const had = s.local.some((x) => x.id === item.id);
  useSheet.setState({
    local: had ? s.local.map((x) => (x.id === item.id ? item : x)) : [...s.local, item],
    pulse: had ? s.pulse : s.pulse + 1,
  });
}

/** A track withdraws an unsigned item (the person unticked every recipient). */
export function unsign(id: string): void {
  const s = useSheet.getState();
  if (s.receipts[id]) return;
  useSheet.setState({ local: s.local.filter((x) => x.id !== id), at: s.at === id ? null : s.at });
}

export function receipt(id: string, words: string, declined = false): void {
  const at = new Date().toISOString();
  useSheet.setState({ receipts: { ...useSheet.getState().receipts, [id]: { at, words, declined } } });
}

// ---------- pointing ----------

interface PointState {
  pointing: boolean;
  refs: PointedRef[];
}

export const usePoint = create<PointState>()(() => ({ pointing: false, refs: [] }));

export function setPointing(on: boolean): void {
  if (usePoint.getState().pointing !== on) usePoint.setState({ pointing: on });
}

export function addRef(ref: PointedRef): void {
  const s = usePoint.getState();
  if (s.refs.some((r) => r.label === ref.label)) return;
  usePoint.setState({ refs: [...s.refs, ref] });
}

export function takeRefs(): PointedRef[] {
  const refs = usePoint.getState().refs;
  usePoint.setState({ refs: [] });
  return refs;
}

export function dropRef(label: string): void {
  usePoint.setState({ refs: usePoint.getState().refs.filter((r) => r.label !== label) });
}

/** What was pointed at in a place the person has left, until they come back to it. */
const left = new Map<string, readonly PointedRef[]>();
let place: string | null = null;

/** The question box stands in this place now; the answer is how it leaves. */
export function boxIn(key: string): () => void {
  place = key;
  left.get(key)?.forEach(addRef);
  left.delete(key);
  return () => {
    const refs = takeRefs();
    if (refs.length) left.set(key, refs);
    place = null;
  };
}

/** What was pointed at for words that were not taken stands beside them again, wherever the person is by now. */
export function giveRefs(key: string, refs: readonly PointedRef[]): void {
  if (key === place) refs.forEach(addRef);
  else if (refs.length) left.set(key, [...(left.get(key) ?? []), ...refs]);
}

/** Words a stage puts into the question box for the person to read, change and send. */
export const useWritten = create<{ text: string; seq: number }>()(() => ({ text: "", seq: 0 }));

/** Puts words into the question box (none: only goes to it), after what stands there, and the focus with them. */
export function writeAsk(text = ""): void {
  useWritten.setState((s) => ({ text, seq: s.seq + 1 }));
}

// ---------- the open popover ----------

export type PopName = "replies" | "look" | "pages" | "projects" | "character" | "ways" | "computers" | "friends" | "about" | "consult" | "files" | "notices" | "due";

export const usePop = create<{ open: PopName | null }>()(() => ({ open: null }));

/** `on`: opens it, also where it is open already. */
export function togglePop(name: PopName, on = usePop.getState().open !== name): void {
  usePop.setState({ open: on ? name : null });
}

export function closePop(): boolean {
  if (!usePop.getState().open) return false;
  usePop.setState({ open: null });
  return true;
}

// ---------- the stage's head ----------

/** A source on the head's row: what the stage reads, and whether it is reading it now. */
export interface HeadSource {
  id: string;
  label: string;
  state: "idle" | "reading" | "done";
  /** Its tooltip. */
  meta?: string;
}

/** The head above the panels: the kicker (whole items step aside), the question, tools and sources. */
export interface HeadSpec {
  kicker?: string[];
  title?: ReactNode;
  /** The title's plain words, for its tooltip when it is cut. */
  titleText?: string;
  /** The title is data (a question, a plan's title) with its key words accented: it reads in its own
   * direction, as a plain string title does. */
  titleData?: boolean;
  tools?: ReactNode;
  sources?: HeadSource[];
}

export const useHead = create<{ spec: HeadSpec | null }>()(() => ({ spec: null }));

// ---------- what the stage handed the shell ----------

interface StageHooks {
  prompts: Prompt[] | null;
  ask: AskHandler | null;
  /** What the question box says while it is empty, where its words go somewhere of the stage's own. */
  hint: string | null;
  key: KeyHandler | null;
  heard: HeardHandler | null;
  /** What stands in the question box beside its own buttons: how the stage takes what is written there. */
  beside: ReactNode;
}

export const useStageHooks = create<StageHooks>()(() => ({ prompts: null, ask: null, hint: null, key: null, heard: null, beside: null }));

/** Tests start from a clean shell. */
export function resetShell(): void {
  useLayers.setState({ focused: null, record: null, slot: null, after: null, blueprint: false });
  useSheet.setState({ open: false, at: null, local: [], receipts: {}, pulse: 0, runs: {}, edits: {} });
  usePoint.setState({ pointing: false, refs: [] });
  left.clear();
  usePop.setState({ open: null });
  useStageHooks.setState({ prompts: null, ask: null, hint: null, key: null, heard: null, beside: null });
  useHead.setState({ spec: null });
  resetDrafts();
  resetKeys();
  backHandler = null;
}
