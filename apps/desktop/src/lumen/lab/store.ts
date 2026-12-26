// The lab on screen (ADR NEXT-a): read from the daemon, moved only through its routes, one move at a time. A
// lab is drawn as the daemon last answered it, never an older one over a newer. The question the person is
// reading stays the one on show while it still waits, whatever comes to the front of the list behind it.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, Lab, LabAsk, LabMoved, LabOption, LabRound, LabSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { joined } from "../../lib/joined";
import { lumenRoute } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";

/** What the person just did, until the daemon has answered it. A question without an option is put away. */
export type Move =
  | { kind: "answer"; ask: string; option?: string }
  | { kind: "keep"; ids: readonly string[]; keep: boolean }
  | { kind: "idea"; id: string; take: boolean }
  | { kind: "undo" };

/** The person's own words on their way to her. */
export interface Saying {
  text: string;
  about: readonly string[];
  /** The question they answer. */
  ask?: string;
  since: number;
}

/** A round the person just made, and the lab before it: it holds the names of what the round took away. */
export interface Told {
  round: LabRound;
  before: Lab;
}

interface LabState {
  id: string | null;
  lab: Lab | null;
  /** Why it could not be read; "" when it was. */
  problem: string;
  /** The question on show, by its id. */
  ask: string | null;
  /** The question the person was reading left the list without them: said until they do something. */
  swapped: boolean;
  move: Move | null;
  /** Why the last move was not taken. */
  refused: string;
  told: Told | null;
  /** What came of something the person had asked her to look up, since their last move. It comes by itself,
   *  while they may be reading the next question. */
  found: (LabRound & { came: number }) | null;
  saying: Saying | null;
  /** A question's own box: what stands in it, kept while it or the panel is closed. */
  own: { ask: string; text: string; open: boolean } | null;
  /** Words that were not taken, and why. */
  unsaid: (Saying & { why: string }) | null;
  /** The person stopped her: nothing starts until they do something. */
  resting: boolean;
}

/** How the person left each design's panel, open or small, while the window is open. */
export const panels = new Map<string, boolean>();

const NONE: LabState = { id: null, lab: null, problem: "", ask: null, swapped: false, move: null, refused: "", told: null, found: null, saying: null, own: null, unsaid: null, resting: false };

export const useLab = create<LabState>()(() => ({ ...NONE }));

/** Grows with every lab opened or left: what comes late for another one is dropped. */
let opened = 0;
/** Every answer has a number, a read the one of the moment it was asked, a move of the moment it was
 *  answered: of two with the same revision the higher one knows more of what she is on. */
let asked = 0;
let shown = 0;

/** The question on show in a lab. */
export const askOf = (lab: Lab, id: string | null): LabAsk | null => lab.asks.find((a) => a.id === id) ?? null;

/** What a lab that came changes on screen. `on`: the person moved past the question on show, so the first
 *  one ready comes next. */
function drawn(s: LabState, lab: Lab, at: number, on: boolean): Partial<LabState> {
  if (s.lab && (lab.rev < s.lab.rev || (lab.rev === s.lab.rev && at < shown))) return {};
  shown = at;
  const next = lab.asks[0]?.id ?? null;
  if (on) return { lab, problem: "", ask: next, swapped: false };
  const stays = askOf(lab, s.ask) !== null;
  return { lab, problem: "", ask: stays ? s.ask : next, swapped: s.swapped || (s.ask !== null && !stays) };
}

/** What the answer to the person's own move changes: only what it did to the question on show is said. */
const moved = (s: LabState, lab: Lab, on: boolean): Partial<LabState> => ({ swapped: false, ...drawn({ ...s, swapped: false }, lab, ++asked, on) });

/** Whether the question on show leaves by what the person is doing now. */
const leaving = (s: LabState): boolean => s.move?.kind === "undo" || (s.move?.kind === "answer" && s.move.ask === s.ask) || (s.saying?.ask !== undefined && s.saying.ask === s.ask);

let reading: Promise<void> | null = null;
let again = false;

/** Reads the lab again; asked for while a read is out, it reads once more after it. */
function read(): Promise<void> {
  again = true;
  reading ??= (async () => {
    while (again) {
      again = false;
      const { id } = useLab.getState();
      const turn = opened;
      const at = ++asked;
      if (!id) break;
      try {
        const lab = await api.lab(id);
        if (turn !== opened) continue;
        const { lab: was } = useLab.getState();
        useLab.setState((s) => drawn(s, lab, at, leaving(s) && askOf(lab, s.ask) === null));
        if (lab.rounds > (was?.rounds ?? 0)) void lookFor();
      } catch (e) {
        // what is drawn stays; the next event reads again
        if (turn === opened && !useLab.getState().lab) useLab.setState({ problem: reasonOf(e, t("lab.read.problem")) });
      }
    }
    reading = null;
  })();
  return reading;
}

/** Her answer to something the person asked her to look up. The lab names only the person's own last round, so
 *  it is looked for among the rounds after that one. */
async function lookFor(): Promise<void> {
  const { id, lab, told } = useLab.getState();
  const since = Math.max(told?.round.n ?? 0, lab?.last?.n ?? 0);
  if (!id || !lab?.tools.search.on || lab.rounds <= since) return;
  const turn = opened;
  try {
    const round = (await api.labRounds(id)).find((r) => r.source === "page" && r.reply && r.n > since && !r.taken_back);
    const { told: now, found } = useLab.getState();
    if (turn === opened && now === told && round && round.id !== found?.id) useLab.setState({ found: { ...round, came: Date.now() } });
  } catch {
    // what she found stands on the canvas; the next round looks for her words again
  }
}

/** Opens a lab: reads it, then has her look once at what it needs. */
export async function openLab(id: string): Promise<void> {
  const turn = ++opened;
  shown = asked;
  useLab.setState({ ...NONE, id });
  await read();
  if (turn === opened && useLab.getState().lab) await think();
}

export function closeLab(): void {
  opened += 1;
  useLab.setState({ ...NONE });
}

/** Reads again after an event, unless what is drawn is newer. */
export function onLabEvent(e: AppEvent): void {
  const s = useLab.getState();
  if (!s.id) return;
  if (e.type === "lab_changed" && e.space_id === s.id && !(s.lab && e.lab_rev !== undefined && e.lab_rev < s.lab.rev)) void read();
  // the daemon may have started again, and what she was on went with it
  if (e.type === "resync") void read().then(() => (idle() ? think() : undefined));
}

/** Nothing waits, nothing is under way and nothing says why. */
function idle(): boolean {
  const { lab, resting } = useLab.getState();
  return !!lab && !resting && !lab.asks.length && !lab.doing.length && !lab.trouble && !lab.held;
}

/** She prepares what the lab needs: when it is opened, after a failure, and after a stop. */
export async function think(): Promise<void> {
  const { id } = useLab.getState();
  if (!id) return;
  const turn = opened;
  try {
    const lab = await api.thinkLab(id);
    if (turn === opened) useLab.setState((s) => ({ ...drawn(s, lab, ++asked, false), resting: false }));
  } catch (e) {
    if (turn === opened) useLab.setState({ refused: reasonOf(e, t("lab.refused")) });
  }
}

/** Ends what she is on; words being read come back unread by their own answer. */
export async function stop(): Promise<void> {
  const { id } = useLab.getState();
  if (!id) return;
  const turn = opened;
  useLab.setState({ resting: true });
  try {
    const lab = await api.stopLab(id);
    if (turn === opened) useLab.setState((s) => drawn(s, lab, ++asked, false));
  } catch (e) {
    if (turn === opened) useLab.setState({ resting: false, refused: reasonOf(e, t("lab.refused")) });
  }
}

const isGone = (e: unknown): boolean => e instanceof DaemonError && e.error === "unknown_ref";

async function make(move: Move, run: (id: string) => Promise<LabMoved>): Promise<boolean> {
  const { id, lab: before, move: busy } = useLab.getState();
  if (!id || !before || busy) return false;
  const turn = opened;
  useLab.setState({ move, refused: "" });
  try {
    const { lab, round } = await run(id);
    if (turn !== opened) return false;
    useLab.setState((s) => ({ ...moved(s, lab, leaving(s)), told: { round, before }, found: null, move: null, unsaid: null, resting: false }));
    return true;
  } catch (e) {
    if (turn !== opened) return false;
    useLab.setState({ move: null, refused: reasonOf(e, t("lab.refused")) });
    // it is not there any more: what is there now is shown
    if (isGone(e)) void read();
    return false;
  }
}

/** The setting the tools of a design are changed in. */
export const openTools = (): void => useMain.getState().navigate({ view: "settings", item: "lab" });

/** One click on an option: its own changes, at once and without a model. */
export async function answer(ask: LabAsk, option: LabOption): Promise<void> {
  const done = await make({ kind: "answer", ask: ask.id, option: option.id }, (id) => api.answerLab(id, { ask_id: ask.id, option_id: option.id }));
  if (done && option.opens) openTools();
}
export const putAway = (ask: LabAsk) => make({ kind: "answer", ask: ask.id }, (id) => api.answerLab(id, { ask_id: ask.id, skip: true }));
export const keep = (ids: string[], on: boolean) => make({ kind: "keep", ids, keep: on }, (id) => api.keepInLab(id, { ids, keep: on }));
export const decide = (idea: string, take: boolean) => make({ kind: "idea", id: idea, take }, (id) => api.decideIdea(id, idea, { take }));
export const undo = () => make({ kind: "undo" }, (id) => api.undoInLab(id));

/** The person's own words, read by a model while they wait. Answers whether they were taken; words that were
 *  not stay theirs, with the reason. */
export async function say(text: string, about: readonly string[] = [], ask?: string): Promise<boolean> {
  const { id, lab: before, saying: busy } = useLab.getState();
  if (!id || !before) return false;
  const saying: Saying = { text, about, since: Date.now(), ...(ask ? { ask } : {}) };
  if (busy) {
    useLab.setState({ unsaid: { ...saying, why: t("lab.say.busy") } });
    return false;
  }
  const turn = opened;
  useLab.setState({ saying, unsaid: null, refused: "" });
  try {
    const { lab, round } = await api.sayInLab(id, { text, ...(about.length ? { about: [...about] } : {}), ...(ask ? { ask_id: ask } : {}) });
    if (turn !== opened) return true;
    // words may leave the question they were said to open: then it stays, with an empty box
    useLab.setState((s) => ({ ...moved(s, lab, leaving(s) && askOf(lab, s.ask) === null), saying: null, unsaid: null, told: { round, before }, found: null, own: ask ? null : s.own, resting: false }));
    return true;
  } catch (e) {
    if (turn !== opened) return false;
    useLab.setState({ saying: null, unsaid: { ...saying, why: reasonOf(e, t("lab.refused")) } });
    if (isGone(e)) void read();
    return false;
  }
}

/** The person writes their own answer to a question, or opens the box for it. */
export const write = (ask: string, text?: string): void => useLab.setState((s) => ({ own: { ask, text: text ?? (s.own?.ask === ask ? s.own.text : ""), open: true } }));
/** They leave it; what they wrote is there when they come back to it. */
export const leaveOwn = (): void => useLab.setState((s) => ({ own: s.own && { ...s.own, open: false }, unsaid: null }));

// ---------- the labs there are ----------

interface LabsState {
  labs: LabSummary[];
  load: "idle" | "reading" | "ready" | "problem";
  problem: string;
}
export const useLabs = create<LabsState>()(() => ({ labs: [], load: "idle", problem: "" }));

export function loadLabs(): Promise<void> {
  return joined("labs", async () => {
    if (useLabs.getState().load !== "ready") useLabs.setState({ load: "reading", problem: "" });
    try {
      useLabs.setState({ labs: (await api.labs()) ?? [], load: "ready", problem: "" });
    } catch (e) {
      useLabs.setState({ load: "problem", problem: reasonOf(e, t("lab.list.problem")) });
    }
  });
}

/** Begins a design from one sentence and opens it. Throws the daemon's words. */
export async function beginLab(sentence: string): Promise<void> {
  const lab = await api.startLab({ sentence });
  await useMain.getState().loadSpaces();
  useMain.getState().navigate(lumenRoute(lab.space_id));
}

export function resetLab(): void {
  closeLab();
  panels.clear();
  reading = null;
  again = false;
  useLabs.setState({ labs: [], load: "idle", problem: "" });
}
