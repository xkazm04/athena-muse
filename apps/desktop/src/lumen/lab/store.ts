// The lab on screen (ADR 0101): read from the daemon, moved only through its routes, one move at a time. A
// lab is drawn as the daemon last answered it, never an older one over a newer. The question the person is
// reading stays the one on show while it still waits, whatever she puts in front of it behind their back; only
// what they caused themselves takes its place, and then it comes after that.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, ChangeWay, KeyProvider, Lab, LabAsk, LabBesideBody, LabChange, LabFact, LabGames, LabMoved, LabOption, LabRound, LabSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { joined } from "../../lib/joined";
import { lumenRoute } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { canAhead, closeGround, openGround, placeAhead, placeBack, roundAgain, roundBack, roundMade, useGround } from "./ground";
import { answered, type Offered } from "./offers";
import { talksIn, turnIn } from "./turn";
import { forgetHalves } from "./views/half";

/** What the person just did, until the daemon has answered it. A question without an option is put away. */
export type Move =
  | { kind: "answer"; ask: string; option?: string }
  | { kind: "keep"; ids: readonly string[]; keep: boolean }
  | { kind: "idea"; id: string; take: boolean }
  | { kind: "hand" }
  | { kind: "offer" }
  | { kind: "undo" };

/** The person's own words on their way to her. */
export interface Saying {
  text: string;
  about: readonly string[];
  /** The question they answer. */
  ask?: string;
  /** They stand in the box under her turn. */
  tells?: boolean;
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
  /** Questions that come before the others once the one on show is settled: the one it took the place of, and
   *  one the person asked for while they were writing. */
  behind: readonly string[];
  /** When the question on show last changed without a click in the panel, in ms. */
  came: number;
  /** When another question came to stand there, however it came, in ms. */
  since: number;
  move: Move | null;
  /** Why the last move was not taken. */
  refused: string;
  told: Told | null;
  /** What came of something the person had asked her to look up, since their last move. It comes by itself,
   *  while they may be reading the next question. */
  found: (LabRound & { came: number }) | null;
  /** What they said, put on the map after her answer: a step of its own that goes back with their words. */
  put: Told | null;
  /** She talks with the person here and does not keep questions ready (ADR 0203). */
  talks: boolean;
  /** Her turn, while it waits for the person. */
  turn: LabRound | null;
  /** The number of her newest turn that was answered. */
  over: number;
  /** A turn of hers that came by itself, since their last move. */
  spoke: LabRound | null;
  /** What stands in the box under her turn. */
  tell: string;
  /** The page they asked for is on its way: `was` is when the one they have was written, `seen` whether she was on it. */
  paging: { was: string; seen: boolean; since: number } | null;
  /** A tool a design can stand beside answers on this computer. */
  near: boolean;
  saying: Saying | null;
  /** The offer they are answering, part by part, until their next step of another kind. */
  offered: Offered | null;
  /** A question's own box: what stands in it, kept while it or the panel is closed. */
  own: { ask: string; text: string; open: boolean; /** Whose proposal it still is, word for word. */ from?: KeyProvider } | null;
  /** What stands in the boxes of other questions, by question. */
  aside: Readonly<Record<string, string>>;
  /** Words that were not taken, and why. */
  unsaid: (Saying & { why: string }) | null;
  /** The person stopped her: nothing starts until they do something. */
  resting: boolean;
  /** Their newest step as the design was opened: what is as old as that is not taken back without a question. */
  entered: number;
  /** The step they are being asked about before it is taken back. */
  older: number | null;
}

/** How the person left each design's panel, open or small, while the window is open. */
export const panels = new Map<string, boolean>();
/** The questions whose pictures have stood large once by themselves. */
export const looked = new Set<string>();

const NONE: LabState = { id: null, lab: null, problem: "", ask: null, swapped: false, behind: [], came: 0, since: 0, aside: {}, move: null, refused: "", told: null, found: null, put: null, talks: false, turn: null, over: 0, spoke: null, tell: "", paging: null, near: false, saying: null, offered: null, own: null, unsaid: null, resting: false, entered: 0, older: null };

export const useLab = create<LabState>()(() => ({ ...NONE }));

/** Where the person was in a lab when they left it: the question they read, and what they had written and not
 *  sent, or what was not taken. It stands there again when they come back, while the window is open. */
const unsent = new Map<string, Partial<Pick<LabState, "ask" | "behind" | "own" | "aside" | "unsaid" | "tell">>>();

/** Grows with every lab opened or left: what comes late for another one is dropped. */
let opened = 0;
/** Every answer has a number, a read the one of the moment it was asked, a move of the moment it was
 *  answered: of two with the same revision the higher one knows more of what she is on. */
let asked = 0;
let shown = 0;

/** The question on show in a lab. */
export const askOf = (lab: Lab, id: string | null): LabAsk | null => lab.asks.find((a) => a.id === id) ?? null;

/** Whether a question is about a clash that this round of the person opened. */
function opens({ round, before }: Told, lab: Lab, ask: LabAsk): boolean {
  const clash = ask.clash ? lab.clashes.find((c) => c.id === ask.clash) : undefined;
  return !!clash && !before.clashes.some((c) => c.id === clash.id) && round.changed.some((c) => c.what === "clash" && (c.id === clash.a || c.id === clash.b));
}

/** Whether the person is at their own words to the question on show: in its box, or waiting for her to read them. */
const writes = (s: LabState): boolean => s.ask !== null && ((!!s.own?.open && s.own.ask === s.ask) || s.saying?.ask === s.ask);

/** What a lab that came says of her: whether she talks here, her turn, and the page that was asked for. */
function hers(s: LabState, lab: Lab): Partial<LabState> {
  // a step taken back may have been the answer to her turn: then it stands again
  const back = (lab.last?.n ?? 0) < (s.lab?.last?.n ?? 0);
  const { turn, over } = turnIn(lab, back ? null : s.turn, back ? 0 : s.over);
  const spoke = s.lab && turn && turn.n > s.lab.rounds && turn.source !== "page" ? turn : s.spoke;
  // a newer step of the person's, taken in another window, is what goes back next
  const put = s.lab && lab.last?.id !== s.lab.last?.id ? null : s.put;
  const writes = lab.doing.some((d) => d.what === "sheet");
  const { paging } = s;
  const came = !paging || (lab.sheet?.at ?? "") !== paging.was || lab.trouble?.what === "sheet" || (paging.seen && !writes);
  return { talks: s.talks || talksIn(lab), turn, over, put, spoke: spoke && spoke.id === turn?.id ? spoke : null, paging: came ? null : { ...paging, seen: writes || paging.seen } };
}

/** What a lab that came changes on screen. `on`: the person moved past the question on show, so the next one
 *  comes. `made`: the round of theirs this lab answers. */
function drawn(s: LabState, lab: Lab, at: number, on: boolean, made?: Told): Partial<LabState> {
  if (s.lab && (lab.rev < s.lab.rev || (lab.rev === s.lab.rev && at < shown))) return {};
  shown = at;
  const stays = !on && askOf(lab, s.ask) !== null;
  const waits = s.behind.filter((id) => id !== s.ask && askOf(lab, id));
  // what the person waits for: the question that the step they took back had answered, one they asked for, or
  // the one that settles a clash of their own making
  const had = made?.before ?? s.lab;
  const told = made ?? s.told;
  const again = made?.round.source === "undo" && made.before.last?.ask ? lab.asks.find((a) => a.ask === made.before.last!.ask) : undefined;
  const own = again ?? lab.asks.find((a) => !(had && askOf(had, a.id)) && (a.asked_for || (told && opens(told, lab, a))));
  const now = { ...hers(s, lab), lab, problem: "" };
  if (own && own.id !== s.ask && stays && writes(s) && !again && !(made && opens(made, lab, own))) return { ...now, behind: [own.id, ...waits] };
  if (stays && (!own || own.id === s.ask)) return { ...now, behind: waits };
  const next = own?.id ?? waits[0] ?? lab.asks[0]?.id ?? null;
  return {
    ...now,
    ask: next,
    behind: [...(stays ? [s.ask!] : []), ...waits.filter((id) => id !== next)],
    swapped: !on && (s.swapped || (s.ask !== null && !stays)),
    came: on || s.ask === null ? s.came : Date.now(),
    since: s.ask === null || next === s.ask ? s.since : Date.now(),
  };
}

/** What the answer to the person's own move changes: only what it did to the question on show is said. */
const moved = (s: LabState, lab: Lab, on: boolean, made: Told): Partial<LabState> => ({ swapped: false, ...drawn({ ...s, swapped: false }, lab, ++asked, on, made) });

/** The places of things go with the step: what made way for a round goes back when it is taken back. */
function placed(round: LabRound, before: Lab, lab: Lab): void {
  if (round.source === "undo") roundBack(before.last?.n ?? 0, round.n);
  else if (round.source === "again") roundAgain(lab.last?.n ?? 0);
  else roundMade();
}

/** Whether the question on show leaves by what the person is doing now: `lab` is what came of it. A step back
 *  or forward takes it along only when it is gone with that step. */
const leaving = (s: LabState, lab: Lab): boolean => (s.move?.kind === "undo" && askOf(lab, s.ask) === null) || (s.move?.kind === "answer" && s.move.ask === s.ask) || (s.saying?.ask !== undefined && s.saying.ask === s.ask);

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
        useLab.setState((s) => drawn(s, lab, at, leaving(s, lab) && askOf(lab, s.ask) === null));
        if (lab.rounds > (was?.rounds ?? 0)) void lookFor(was);
      } catch (e) {
        // what is drawn stays; the next event reads again
        if (turn === opened && !useLab.getState().lab) useLab.setState({ problem: reasonOf(e, t("lab.read.problem")) });
      }
    }
    reading = null;
  })();
  return reading;
}

/** What came of the person's words after her answer: something they asked her to look up, and what they said put on the map.
 *  The lab names only the person's own last round, so both are looked for among the rounds after that one. `was` is the
 *  lab as it stood before. */
async function lookFor(was: Lab | null): Promise<void> {
  const { id, lab, told, talks } = useLab.getState();
  const since = Math.max(told?.round.n ?? 0, lab?.last?.n ?? 0);
  if (!id || !lab || !(lab.tools.search.on || talks) || lab.rounds <= since) return;
  const turn = opened;
  try {
    const later = (await api.labRounds(id)).filter((r) => r.n > since && !r.taken_back);
    const round = later.find((r) => r.source === "page" && r.reply);
    const step = later.find((r) => r.source === "put");
    const { told: now, found, put } = useLab.getState();
    if (turn !== opened || now !== told) return;
    if (round && round.id !== found?.id) useLab.setState({ found: { ...round, came: Date.now() } });
    if (step && step.id !== put?.round.id) useLab.setState({ put: { round: step, before: was ?? lab } });
  } catch {
    // it stands on the canvas; the next round looks for the words again
  }
}

/** Opens a lab: reads it, then has her look once at what it needs. */
export async function openLab(id: string): Promise<void> {
  const turn = ++opened;
  shown = asked;
  useLab.setState({ ...NONE, ...unsent.get(id), id });
  unsent.delete(id);
  void openGround(id);
  await read();
  if (turn === opened) useLab.setState((s) => ({ entered: s.lab?.last?.n ?? 0, swapped: false }));
  if (turn === opened && useLab.getState().lab) await think();
  if (turn === opened) void lookBeside();
}

export function closeLab(): void {
  opened += 1;
  const { id, ask, behind, own, aside, unsaid, saying, tell } = useLab.getState();
  // words she is reading are on their way: they do not stand in the box again
  if (id) unsent.set(id, { ask, behind, own: saying?.ask && saying.ask === own?.ask ? null : own, aside, unsaid, tell: saying?.tells ? "" : tell });
  closeGround();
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
  useLab.setState({ resting: true, paging: null });
  try {
    const lab = await api.stopLab(id);
    if (turn === opened) useLab.setState((s) => drawn(s, lab, ++asked, false));
  } catch (e) {
    if (turn === opened) useLab.setState({ resting: false, refused: reasonOf(e, t("lab.refused")) });
  }
}

const isGone = (e: unknown): boolean => e instanceof DaemonError && e.error === "unknown_ref";

async function make(move: Move, run: (id: string) => Promise<LabMoved>, offered: (s: LabState, lab: Lab) => Offered | null = () => null): Promise<boolean> {
  const { id, lab: before, move: busy } = useLab.getState();
  if (!id || !before || busy) return false;
  const turn = opened;
  useLab.setState({ move, refused: "" });
  try {
    const { lab, round } = await run(id);
    if (turn !== opened) return false;
    placed(round, before, lab);
    useLab.setState((s) => ({ ...moved(s, lab, leaving(s, lab), { round, before }), told: { round, before }, found: null, put: null, spoke: null, offered: offered(s, lab), move: null, unsaid: null, resting: false, older: null }));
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
/** What the person changed where it stands, at once and without a model. */
const byHand = async (changes: LabChange[]): Promise<LabRound | null> => ((await make({ kind: "hand" }, (id) => api.handInLab(id, { changes }))) ? (useLab.getState().told?.round ?? null) : null);
/** Ms something else may take before what the person did by hand is refused with a reason. */
const HAND_WAITS = 15_000;
/** Until no step is on its way; whether that came to be, in the same design. */
const settled = (): Promise<boolean> =>
  new Promise((ok) => {
    const turn = opened;
    const ends = (done: boolean) => {
      off();
      clearTimeout(late);
      ok(done);
    };
    const off = useLab.subscribe((s) => (turn !== opened ? ends(false) : s.move ? undefined : ends(true)));
    const late = setTimeout(() => ends(false), HAND_WAITS);
  });
let line: Promise<unknown> | null = null;
/** One after the other: somebody who writes fast is faster than the daemon, and no thought is lost for that. */
export function hand(changes: LabChange[]): Promise<LabRound | null> {
  const before = line;
  const turn = opened;
  const done = (async () => {
    if (before) await before;
    if (turn !== opened) return null;
    if (useLab.getState().move && !(await settled())) {
      if (turn === opened) useLab.setState({ refused: t("lab.refused") });
      return null;
    }
    return byHand(changes);
  })();
  const mine = done.catch(() => null).finally(() => void (line === mine && (line = null)));
  line = mine;
  return done;
}
/** Parts of what she would change, taken and left in one step. */
export function answerOffer(take: readonly string[], leave: readonly string[]): Promise<boolean> {
  const before = useLab.getState().lab;
  return make({ kind: "offer" }, (id) => api.offerInLab(id, { take: [...take], leave: [...leave] }), (s, lab) => before && answered(s.offered, before, lab, take, leave));
}
/** How she changes this design from now on. It is no step: nothing of the design changes, and nothing starts. */
export async function setWay(way: ChangeWay): Promise<void> {
  const { id, lab: now } = useLab.getState();
  if (!id || !now || (now.way ?? "do") === way) return;
  const turn = opened;
  try {
    const lab = await api.wayInLab(id, { way });
    if (turn === opened) useLab.setState((s) => drawn(s, lab, ++asked, false));
  } catch (e) {
    if (turn === opened) useLab.setState({ refused: reasonOf(e, t("lab.refused")) });
  }
}
export const undo = () => make({ kind: "undo" }, (id) => api.undoInLab(id));
/** Takes the newest step back, by its button, by its key or by a word: things that were moved, or a change of the design, in
 *  the order it happened. One from before this sitting is asked about first. Answers which it was, null for none. */
export function stepBack(): "place" | "older" | "round" | null {
  const { lab, entered } = useLab.getState();
  if (lab && placeBack(lab.last?.n ?? 0)) return "place";
  if (!lab?.last) return null;
  if (lab.last.n <= entered) {
    useLab.setState({ older: lab.last.n });
    return "older";
  }
  void undo();
  return "round";
}
/** What was taken back last stands again. */
export const redo = async (): Promise<boolean> => placeAhead() || make({ kind: "undo" }, (id) => api.againInLab(id));
/** The same by its key: nothing happens while there is nothing to do again. */
export function stepAhead(): void {
  if (canAhead(useGround.getState(), useLab.getState().lab?.rounds ?? -1)) void redo();
}

/** The person's own words, read by a model while they wait. Answers whether they were taken; words that were
 *  not stay theirs, with the reason. `first`: what they would change is offered this time, whatever the way is. */
export const say = (text: string, about: readonly string[] = [], ask?: string, first = false, tells = false): Promise<boolean> =>
  told(text, about, (id) => api.sayInLab(id, { text, ...(about.length ? { about: [...about] } : {}), ...(ask ? { ask_id: ask } : {}), ...(first ? { first } : {}) }), ask, tells);

async function told(text: string, about: readonly string[], send: (id: string) => Promise<LabMoved>, ask?: string, tells = false): Promise<boolean> {
  const { id, lab: before, saying: busy } = useLab.getState();
  if (!id || !before) return false;
  const saying: Saying = { text, about, since: Date.now(), ...(ask ? { ask } : {}), ...(tells ? { tells } : {}) };
  if (busy) {
    useLab.setState({ unsaid: { ...saying, why: t("lab.say.busy") } });
    return false;
  }
  const turn = opened;
  useLab.setState({ saying, unsaid: null, refused: "" });
  try {
    const { lab, round } = await send(id);
    if (turn !== opened) return true;
    placed(round, before, lab);
    // words may leave the question they were said to open: then it stays, with an empty box
    useLab.setState((s) => ({ ...moved(s, lab, leaving(s, lab) && askOf(lab, s.ask) === null, { round, before }), saying: null, unsaid: null, told: { round, before }, found: null, put: null, spoke: null, ...(tells ? { tell: "" } : {}), offered: null, own: ask && s.own?.ask === ask ? null : s.own, resting: false }));
    return true;
  } catch (e) {
    const why = reasonOf(e, t("lab.refused"));
    if (turn !== opened) {
      // they left it meanwhile, or came back: their words wait there either way
      const unsaid = { ...saying, why };
      const back = tells ? { unsaid, tell: text } : { unsaid };
      if (useLab.getState().id === id) useLab.setState(back);
      else unsent.set(id, { ...unsent.get(id), ...back });
      return false;
    }
    useLab.setState({ saying: null, unsaid: { ...saying, why } });
    if (isGone(e)) void read();
    return false;
  }
}

/** What the person tells her in the box under her turn. */
export const tellHer = (text: string): void => useLab.setState({ tell: text });
/** All of it goes in one go; the box is empty once she has it. */
export const sendTold = (): Promise<boolean> => say(useLab.getState().tell.trim(), [], undefined, false, true);

/** Has her write the design on one page. The one that is there stays until the new one comes. */
export async function writePage(): Promise<void> {
  const { id, lab: now, paging } = useLab.getState();
  if (!id || !now || paging) return;
  const turn = opened;
  useLab.setState({ paging: { was: now.sheet?.at ?? "", seen: false, since: Date.now() }, refused: "" });
  try {
    const lab = await api.sheetInLab(id);
    if (turn === opened) useLab.setState((s) => ({ ...drawn(s, lab, ++asked, false), resting: false }));
  } catch (e) {
    if (turn === opened) useLab.setState({ paging: null, refused: reasonOf(e, t("lab.refused")) });
  }
}

/** What the tool beside the design says now. Where none is, whether there is one to stand beside: nobody who builds
 *  something else hears of it. Nothing it does not answer is a refusal of anything the person did. */
export async function lookBeside(): Promise<void> {
  const { id, lab: now } = useLab.getState();
  if (!id || !now) return;
  const turn = opened;
  try {
    if (now.beside) {
      const lab = await api.besideLab(id, { do: "look" });
      if (turn === opened) useLab.setState((s) => drawn(s, lab, ++asked, false));
    } else {
      const { games } = await api.gamesOfLab(id);
      if (turn === opened) useLab.setState({ near: games.length > 0 });
    }
  } catch {
    // the page says it, where it is read
  }
}
/** Something the person does about it; whether it was taken. */
export async function besides(body: LabBesideBody): Promise<boolean> {
  const { id } = useLab.getState();
  if (!id) return false;
  const turn = opened;
  useLab.setState({ refused: "" });
  try {
    const lab = await api.besideLab(id, body);
    if (turn === opened) useLab.setState((s) => ({ ...drawn(s, lab, ++asked, false), resting: false }));
    return true;
  } catch (e) {
    if (turn === opened) useLab.setState({ refused: reasonOf(e, t("lab.refused")) });
    return false;
  }
}
/** The games of the tool at an address, or why there are none. */
export async function gamesBeside(address?: string): Promise<LabGames | string> {
  const { id } = useLab.getState();
  try {
    return await api.gamesOfLab(id ?? "", address);
  } catch (e) {
    return reasonOf(e, t("lab.refused"));
  }
}
/** What one of its decisions says is brought to her, and she shows what it changes here. */
export const bringFrom = (fact: LabFact, text: string): Promise<boolean> => told(text, fact.points, (id) => api.bringToLab(id, fact.key));

/** The person writes their own answer to a question, or opens the box for it. */
export const write = (ask: string, text?: string): void =>
  useLab.setState((s) => {
    if (s.own?.ask === ask) return { own: { ...(text === undefined ? s.own : { ask, text }), open: true } };
    return { own: { ask, text: text ?? s.aside[ask] ?? "", open: true }, aside: s.own?.text ? { ...s.aside, [s.own.ask]: s.own.text } : s.aside };
  });
/** Another maker's answer goes into the person's own words, to change and send; what they had written stays before it. */
export function take(ask: string, text: string, from: KeyProvider): void {
  const { own, aside } = useLab.getState();
  const had = ((own?.ask === ask ? own.text : aside[ask]) ?? "").trim();
  write(ask, had && had !== text ? `${had}\n${text}` : text);
  if (!had || had === text) useLab.setState((s) => ({ own: s.own && { ...s.own, from } }));
}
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
  forgetHalves();
  unsent.clear();
  panels.clear();
  looked.clear();
  reading = null;
  again = false;
  useLabs.setState({ labs: [], load: "idle", problem: "" });
}
