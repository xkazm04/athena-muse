// A question from the dock as her turn: `POST /run` with the open project's id, streamed into the voice
// as it arrives. Events of another turn, or at or below the last applied, are refused (ADR 0050). What a
// turn showed (report parts, the memories she recalled) is kept here for the use track to draw, while its
// page stands. Its words are read on after that, one turn a project, so her answer follows the person
// (ADR NEXT-i). A stream lost before the turn ended reads the kept reply back, under the turn's own id. A turn
// outside any project is written down whole as well, for the thread on Home (partner/live.ts, ADR 0119).

import { create } from "zustand";
import { CORE, type Character, type OfferPart, type OutlineMode, type OutlineSlot, type Phrase, type RecalledItem, type RunBody, type ShapeAsk, type ShownBlocks, type SlotState, type Turn, type TurnEvent } from "../../lib/contract";
import * as api from "../../lib/api";
import { streamRun } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { resetTalk, talks } from "../partner/live";
import { goesAgain, keepUnsent } from "./drafts";
import { catchKey } from "./keys/store";
import { useSheet } from "./state";
import { answerTurn, type TurnWords, useVoice } from "./words";

export interface TurnState {
  /** The turn on screen, from its `start`. */
  turnId: string | null;
  /** The project it ran in ("" for core). */
  spaceId: string;
  /** Report parts she showed in it, the last shown first. */
  blocks: ShownBlocks[];
  recalled: RecalledItem[];
  running: boolean;
  /** The question as it was sent, so a turn can be asked again (the use track's "not this one"). */
  text: string;
  /** Memories left out of its recall (ADR 0048). */
  exclude: string[];
  /** A need's turn: what would shape the answer, and the offer to keep it; null when it said neither. */
  asks: ShapeAsk[] | null;
  offer: OfferPart | null;
  /** A need's turn in threads (ADR NEXT-e): the page's outline before its parts, null without one. */
  outline: OutlineSlot[] | null;
  /** Each slot of it being built or failed, by its id; a slot not here waits, one filled is in `blocks`. */
  slots: Record<string, SlotNow>;
  /** The look the outline chose for the space it ran in, worn at once (the need's store reads it). */
  look: { spaceId: string; character: Character } | null;
  /** How the outline said the reply starts (COMPOSITION.md 1): questions while the page waits for them. */
  mode: OutlineMode | null;
}

/** One slot's state while its part is built. */
export interface SlotNow {
  state: SlotState;
  reason?: string;
  reason_code?: Phrase;
}

const IDLE: TurnState = { turnId: null, spaceId: "", blocks: [], recalled: [], running: false, text: "", exclude: [], asks: null, offer: null, outline: null, slots: {}, look: null, mode: null };

export const useTurn = create<TurnState>()(() => ({ ...IDLE }));

/** The turn drawing into `useTurn`: the one whose page stands. */
let current: Reading | null = null;
/** Each project's turn being read, by its id ("" for core). */
const readers = new Map<string, Reading>();
interface Reading {
  ctl: AbortController;
  space: string;
  words: TurnWords | null;
  /** Another question takes its place: it is read no more, and its own words are kept when it never began. */
  yield: (to: string) => void;
}
/** Her turns still coming, by project ("" for core): what the dock's Stop ends. `turnId` is null until its
 *  `start`, `stopping` once the person pressed Stop. */
export const useComing = create<{ turns: Record<string, { turnId: string | null; stopping: boolean }> }>()(() => ({ turns: {} }));
const setComing = (space: string, now: { turnId: string | null; stopping: boolean } | null) =>
  useComing.setState(({ turns }) => {
    const next = { ...turns };
    if (now) next[space] = now;
    else delete next[space];
    return { turns: next };
  });

/** Stop, pressed in the dock: her turn in `space` ends where it stands and what she said stays. The daemon
 *  ends its stream; when it cannot be told, the turn goes on and Stop can be pressed again. */
export function stopTurn(space: string): void {
  const coming = useComing.getState().turns[space];
  if (!coming || coming.stopping) return;
  setComing(space, { ...coming, stopping: true });
  if (!coming.turnId) return; // not started: its `start` sends the stop
  tellStop(space, coming.turnId);
}

function tellStop(space: string, turnId: string): void {
  void Promise.resolve()
    .then(() => api.stopTurn(turnId))
    .catch(() => {
      const now = useComing.getState().turns[space];
      if (now?.turnId === turnId) setComing(space, { ...now, stopping: false });
    });
}

/** The turns whose stream was lost, by id: each reads its kept reply back. */
const lost = new Map<string, { space: string; read: () => void }>();

useMain.subscribe((state, before) => {
  if (state.resynced !== before.resynced) for (const turn of [...lost.values()]) turn.read(); // any may have ended
  else if (state.turnDone !== before.turnDone) lost.get(state.turnDone.turn ?? "")?.read();
});

/** The page the turn drew on is left: it draws no more parts there. The turn runs on and its words are
 *  still read (ADR NEXT-i). */
export function leaveTurn(): void {
  current = null;
  if (useTurn.getState().running) useTurn.setState({ running: false });
}

/** The daemon stamps a question by its own clock, which may stand a little behind the window's. */
const ARRIVED_SLACK_MS = 2000;

/** Asks her `text` in `spaceId` (core when omitted) and streams her reply into the voice; `exclude`
 *  leaves memories out of what she recalls; `answers` are a need's asks the person picked (ask id to
 *  option id). `typed`: they are the person's own words, which are kept for them when they never reach her
 *  (shell/drafts.ts); outside any project they always are. */
export async function runTurn(
  text: string,
  spaceId?: string,
  { exclude = [], answers, typed = !spaceId && !answers }: { exclude?: string[]; answers?: Record<string, string>; typed?: boolean } = {},
): Promise<void> {
  if (catchKey(text)) return; // a key goes into its own field, never to her (ADR NEXT-uk)
  // A new question here stops the one still running on this page (a pick, Try again): its late parts
  // would draw over the new ones. Leaving a page does not stop a turn (ADR NEXT-f).
  const before = useTurn.getState();
  if (current && before.running && before.turnId) stopInDaemon(before.turnId);
  const key = spaceId ?? "";
  current?.yield(text);
  if (current && current.space !== key) current.words?.drop(); // stopped: nothing more of it comes
  readers.get(key)?.yield(text); // one left in this project: she finishes it, the dock is the new one's
  for (const [id, turn] of lost) if (turn.space === key) lost.delete(id);
  const ctl = new AbortController();
  const since = Date.now();
  const mine: Reading = {
    ctl,
    space: key,
    words: null,
    yield: (to) => {
      if (ctl.signal.aborted) return;
      ctl.abort();
      if (typed && !turnId && !ended && to !== text) void arrived(key, text, since).then((there) => there || keepUnsent(key, text));
    },
  };
  current = mine;
  readers.set(key, mine);
  if (typed) goesAgain(key, text);
  setComing(key, { turnId: null, stopping: false });
  /** The person pressed Stop on this turn: its end is theirs, not a lost connection. */
  const stopping = () => readers.get(key) === mine && useComing.getState().turns[key]?.stopping === true;
  let lastSeq = 0;
  let turnId: string | null = null;
  let ended = false;
  // her words stay with the project the turn is in; outside any, the thread on Home has them too
  const voice = answerTurn(text, spaceId || null);
  const talk = key === CORE ? talks(text, useVoice.getState().seq) : null;
  const words = both(voice, talk);
  mine.words = words;
  useTurn.setState({ ...IDLE, spaceId: key, running: true, text, exclude });
  const draw = (patch: Partial<TurnState>) => {
    if (current === mine) useTurn.setState(patch);
  };

  const accept = (e: TurnEvent): boolean => {
    if (ctl.signal.aborted) return false;
    if (e.type === "start") turnId = e.turn_id;
    else if (turnId && e.turn_id && e.turn_id !== turnId) return false;
    if (typeof e.seq === "number") {
      if (e.seq <= lastSeq) return false;
      lastSeq = e.seq;
    }
    return true;
  };

  const body: RunBody = { text, ...(spaceId ? { space_id: spaceId } : {}), ...(exclude.length ? { exclude } : {}), ...(answers ? { answers } : {}) };
  try {
    await streamRun(
      body,
      (e) => {
        if (!accept(e)) return;
        talk?.hear(e);
        if (e.type === "outline") useTurn.setState({ mode: e.mode ?? "answer" });
        switch (e.type) {
          case "start":
            draw({ turnId: e.turn_id });
            if (readers.get(key) === mine) {
              const asked = stopping();
              setComing(key, { turnId: e.turn_id, stopping: asked });
              if (asked) tellStop(key, e.turn_id);
            }
            words.simulated(e.simulated);
            break;
          case "text":
            words.text(e.delta);
            break;
          case "tool":
            words.doing(e.label);
            if (e.memory) words.remembered(e.memory);
            break;
          case "card":
            // The gate filed a card: the sheet's card pulses; the store reads the cards again.
            useSheet.setState({ pulse: useSheet.getState().pulse + 1 });
            void useMain.getState().loadCards();
            break;
          case "blocks":
            draw({ blocks: [e.shown, ...useTurn.getState().blocks] });
            break;
          case "recalled":
            draw({ recalled: e.items });
            break;
          case "shape":
            draw({ asks: e.asks });
            break;
          case "offer":
            draw({ offer: { kind: "offer", life: e.life, why: e.why, why_code: e.why_code } });
            break;
          case "outline":
            draw({ outline: e.slots, slots: {}, ...(e.character ? { look: { spaceId: key, character: e.character } } : {}) });
            if (e.character && current === mine) wearCharacter(key, e.character);
            break;
          case "slot":
            draw({ slots: { ...useTurn.getState().slots, [e.id]: { state: e.state, reason: e.reason, reason_code: e.reason_code } } });
            break;
          case "spoken":
            words.spoken(e.line);
            break;
          case "error":
            ended = true;
            if (stopping()) words.stopped(t("ask.stopped"));
            else words.end(said(e.reason, e.reason_code), e.reason_code?.code);
            break;
          case "done":
            ended = true;
            words.end();
            break;
        }
      },
      ctl.signal,
    );
    if (!ctl.signal.aborted && !ended) {
      if (stopping()) words.stopped(t("ask.stopped"));
      else if (turnId) void lose(words, key, turnId);
      else words.end();
    }
  } catch (e) {
    if (!ctl.signal.aborted && !ended) {
      if (turnId) void lose(words, key, turnId);
      else words.end(reasonOf(e, t("ask.unreachable")));
    }
  } finally {
    if (typed && !turnId && !ctl.signal.aborted) keepUnsent(key, text);
    if (readers.get(key) === mine) {
      readers.delete(key);
      setComing(key, null);
    }
    if (current === mine) {
      current = null;
      useTurn.setState({ running: false });
    }
  }
}

/** Whether words that were given up before she began had reached her all the same: the conversation has them then. When it
 *  cannot be read nobody knows, and they are kept. */
async function arrived(space: string, text: string, since: number): Promise<boolean> {
  try {
    const turns = await api.conversation(space || CORE);
    return turns.some((x) => x.role === "person" && x.text === text && Date.parse(x.created) >= since - ARRIVED_SLACK_MS);
  } catch {
    return false;
  }
}

/** Her voice, told how a turn ends together with the thread that writes it down. */
function both(words: TurnWords, talk: ReturnType<typeof talks> | null): TurnWords {
  if (!talk) return words;
  return {
    ...words,
    end: (reason, code) => {
      talk.end(reason, code);
      words.end(reason, code);
    },
    lost: (why, again) => {
      talk.lost(why, again);
      words.lost(why, again);
    },
    kept: (text, reason, asked) => {
      talk.kept(text, reason, asked);
      words.kept(text, reason, asked);
    },
    stopped: (why) => {
      talk.stopped(why);
      words.stopped(why);
    },
    drop: () => {
      talk.drop();
      words.drop();
    },
  };
}

/** The person pressed Stop on this kept reply: a fact, not a failure. */
export const byPerson = (reply: Turn): boolean => reply.stopped_code?.code === "engines.stopped";

/** The stream of `turnId` was lost before it ended. She may still be writing, or have finished: her reply
 *  is read back now, when `turn_done` names the turn, and when the person asks. */
function lose(words: TurnWords, space: string, turnId: string): Promise<void> {
  const read = async (asked: boolean) => {
    let turns: Turn[];
    try {
      turns = await api.conversation(space || CORE);
    } catch (e) {
      if (lost.has(turnId)) words.lost(`${t("ask.lost")}\n${reasonOf(e, t("ask.unreachable"))}`, again);
      return;
    }
    if (!lost.has(turnId)) return; // a newer turn took its place
    const reply = turns.find((x) => x.id === turnId && x.role === "athena");
    if (!reply) {
      words.lost(asked ? `${t("ask.lost")}\n${t("ask.lost.unread")}` : t("ask.lost"), again);
      return;
    }
    lost.delete(turnId);
    const streamed = reply.text || (reply.parts ?? []).map((p) => (p.kind === "text" ? p.text : "")).join("");
    const why = reply.stopped && said(reply.stopped, reply.stopped_code);
    // A reply closed with no words (Athena closed before she answered) leaves what had come on screen.
    if (!streamed && why && !byPerson(reply)) words.end(why);
    else words.kept(streamed, why, byPerson(reply));
  };
  const again = () => void read(true);
  lost.set(turnId, { space, read: () => void read(false) });
  words.lost(t("ask.lost"), again);
  return read(false);
}

function stopInDaemon(turnId: string): void {
  void Promise.resolve()
    .then(() => api.stopTurn(turnId))
    .catch(() => undefined); // a turn that ended already has nothing to stop
}

/** A look chosen in a turn, on its space in the main store at once, so the frame wears it before the
 *  projects are read again (a need's summary is the need store's, which follows `look`). */
function wearCharacter(spaceId: string, character: Character): void {
  const { spaces } = useMain.getState();
  if (spaces.some((s) => s.id === spaceId)) useMain.setState({ spaces: spaces.map((s) => (s.id === spaceId ? { ...s, character } : s)) });
}

/** The turn on screen is put away (its need was forgotten): it is read no more. Other projects' turns
 *  keep coming. */
export function resetTurn(): void {
  const space = useTurn.getState().spaceId;
  current?.ctl.abort();
  current = null;
  readers.get(space)?.ctl.abort();
  readers.delete(space);
  setComing(space, null);
  for (const [id, turn] of lost) if (turn.space === space) lost.delete(id);
  if (space === CORE) resetTalk();
  useTurn.setState({ ...IDLE });
}
