// A question from the dock as her turn: `POST /run` with the open project's id, streamed into the voice
// as it arrives. Events of another turn, or at or below the last applied, are refused (ADR 0050). What a
// turn showed (report parts, the memories she recalled) is kept here for the use track to draw.

import { create } from "zustand";
import type { Character, OfferPart, OutlineMode, OutlineSlot, Phrase, RecalledItem, RunBody, ShapeAsk, ShownBlocks, SlotState, TurnEvent } from "../../lib/contract";
import * as api from "../../lib/api";
import { streamRun } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { useSheet } from "./state";
import { beginTurn, endTurn, turnDoing, turnSimulated, turnSpoken, turnText, useVoice } from "./words";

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

let current: AbortController | null = null;

/** Stops the turn on screen from drawing (another project): the turn itself runs to its end in the daemon
 *  and is kept, so coming back shows it (ADR NEXT-f). */
export function abortTurn(): void {
  current?.abort();
  current = null;
  if (useTurn.getState().running) {
    useTurn.setState({ running: false });
    endTurn();
  }
}

/** Asks her `text` in `spaceId` (core when omitted) and streams her reply into the voice; `exclude`
 *  leaves memories out of what she recalls; `answers` are a need's asks the person picked (ask id to
 *  option id). */
export async function runTurn(
  text: string,
  spaceId?: string,
  { exclude = [], answers }: { exclude?: string[]; answers?: Record<string, string> } = {},
): Promise<void> {
  // A new question here stops the one still running in this window (a pick, Try again): its late parts
  // would draw over the new ones. Leaving a page does not stop a turn (ADR NEXT-f).
  const before = useTurn.getState();
  if (current && before.running && before.turnId) stopInDaemon(before.turnId);
  current?.abort();
  const ctl = new AbortController();
  current = ctl;
  let lastSeq = 0;
  let turnId: string | null = null;
  beginTurn(text, spaceId || null); // her words stay with the project the turn is in
  useTurn.setState({ ...IDLE, spaceId: spaceId ?? "", running: true, text, exclude });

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
        if (e.type === "outline") useTurn.setState({ mode: e.mode ?? "answer" });
        switch (e.type) {
          case "start":
            useTurn.setState({ turnId: e.turn_id });
            turnSimulated(e.simulated);
            break;
          case "text":
            turnText(e.delta);
            break;
          case "tool":
            turnDoing(e.label);
            break;
          case "card":
            // The gate filed a card: the sheet's card pulses; the store reads the cards again.
            useSheet.setState({ pulse: useSheet.getState().pulse + 1 });
            void useMain.getState().loadCards();
            break;
          case "blocks":
            useTurn.setState({ blocks: [e.shown, ...useTurn.getState().blocks] });
            break;
          case "recalled":
            useTurn.setState({ recalled: e.items });
            break;
          case "shape":
            useTurn.setState({ asks: e.asks });
            break;
          case "offer":
            useTurn.setState({ offer: { kind: "offer", life: e.life, why: e.why, why_code: e.why_code } });
            break;
          case "outline":
            useTurn.setState({ outline: e.slots, slots: {}, ...(e.character ? { look: { spaceId: spaceId ?? "", character: e.character } } : {}) });
            if (e.character) wearCharacter(spaceId ?? "", e.character);
            break;
          case "slot":
            useTurn.setState({ slots: { ...useTurn.getState().slots, [e.id]: { state: e.state, reason: e.reason, reason_code: e.reason_code } } });
            break;
          case "spoken":
            turnSpoken(e.line);
            break;
          case "error":
            endTurn(said(e.reason, e.reason_code));
            break;
          case "done":
            endTurn();
            break;
        }
      },
      ctl.signal,
    );
    if (!ctl.signal.aborted && useVoice.getState().speaking) endTurn();
  } catch (e) {
    if (!ctl.signal.aborted) endTurn(reasonOf(e, t("ask.unreachable")));
  } finally {
    if (current === ctl) {
      current = null;
      useTurn.setState({ running: false });
    }
  }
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

export function resetTurn(): void {
  current?.abort();
  current = null;
  useTurn.setState({ ...IDLE });
}
