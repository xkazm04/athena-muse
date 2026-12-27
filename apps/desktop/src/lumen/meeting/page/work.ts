// She works on a page that nobody looks at yet (talk/work.ts): the wish's own, while the meeting goes on. It is asked
// there as any other is, by this window, so it is live when it opens; and what the meeting is told of it is what
// stands there. A page that was asked before the window was closed is read back, and asked only when it never was.

import * as api from "../../../lib/api";
import type { ShapeAsk, Turn } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { isOpenAsk } from "../../needs/Decision";
import { placesOf, type Place } from "../../needs/outline";
import { leadOf, pageOf, threadOf } from "../../needs/page";
import { OVERVIEW } from "../../needs/slots";
import { forgetNeed } from "../../needs/store";
import { runTurn, stopTurn, useComing, useTurn } from "../../shell/turn";
import type { MadePage } from "../kept";
import type { PartNow, WorkNow } from "../talk/meet";

const AS: Partial<Record<string, PartNow["as"]>> = { checklist: "check", timeline: "time", [OVERVIEW]: "whole" };
const AT: Record<Place["state"], PartNow["at"]> = { filled: "done", building: "on", waiting: "waits", later: "waits", failed: "failed" };
/** So much of her answer is told. */
const ANSWER = 180;

const partOf = ({ slot, state }: Place): PartNow => ({ id: slot.id, title: slot.title, holds: slot.holds, as: AS[slot.kind] ?? "list", at: AT[state] });
const askOf = ({ id, ask, options }: ShapeAsk) => ({ id, ask, options: options.map((o) => o.label) });

/** Her answer as it is kept; null while she has not finished one. */
export function kept(turns: readonly Turn[]): WorkNow | null {
  if (!turns.some((x) => x.role === "athena" && threadOf(x) === null)) return null;
  const page = pageOf([...turns]);
  const later = page.mode === "questions";
  const parts = placesOf(page.outline, page.blocks, {}, page.failed, false, later).map(partOf);
  if (page.stopped) return { at: "failed", parts, asks: [], answer: "" };
  const { answer } = page;
  return { at: "done", parts, asks: later ? page.asks.filter(isOpenAsk).map(askOf) : [], answer: leadOf(answer, ANSWER) ?? answer };
}

/** How far she is while the answer comes. */
function coming(): WorkNow {
  const { outline, blocks, slots, mode } = useTurn.getState();
  return { at: "on", parts: placesOf(outline ?? [], [...blocks].reverse(), slots, [], true, mode === "questions").map(partOf), asks: [], answer: "" };
}

/** See `Page.work` (talk/meet.ts). */
export function workOn({ id, words, begun }: MadePage, tell: (now: WorkNow) => void): () => void {
  let on = true;
  let done = false;
  const say = (now: WorkNow) => {
    if (!on || done) return;
    done = now.at !== "on";
    tell(now);
  };

  /** Reads what stands there. `asked`: the question went out, or it is not known whether it did. */
  async function read(asked: boolean): Promise<void> {
    let turns: Turn[];
    try {
      turns = await api.conversation(id);
    } catch {
      // not there any more, or not to be had right now: at the end it is asked for again
      return asked ? undefined : say({ at: "failed", parts: [], asks: [], answer: "" });
    }
    const now = kept(turns);
    if (now) say(now);
    else if (asked || !on) return;
    else if (turns.length) say(coming());
    else void ask();
  }

  async function ask(): Promise<void> {
    await runTurn(words, id);
    await read(true);
    // it never began: refused, or nobody answered. One whose stream was lost still comes to its end by itself
    const { spaceId, turnId } = useTurn.getState();
    if (spaceId === id && turnId === null) say({ at: "failed", parts: [], asks: [], answer: "" });
  }

  const offs = [
    useTurn.subscribe((s) => {
      if (s.spaceId === id && s.running) say(coming());
    }),
    useMain.subscribe((s, was) => {
      if ((s.turnDone !== was.turnDone && s.turnDone.space === id) || s.resynced !== was.resynced) void read(true);
    }),
  ];
  if (begun) void read(false);
  else void ask();
  return () => {
    on = false;
    for (const off of offs) off();
  };
}

/** So long it is waited for her to stop before a page is thrown away. */
const STOPS_MS = 20_000;

/** See `Page.undo` (talk/meet.ts). A page is not thrown away while she writes on it. When it cannot be, it goes by
 *  itself after its days, as every page does that nobody keeps. */
export async function undo(id: string): Promise<void> {
  stopTurn(id);
  await new Promise<void>((over) => {
    let off = () => {};
    const look = () => {
      if (useComing.getState().turns[id]) return;
      off();
      clearTimeout(enough);
      over();
    };
    const enough = setTimeout(over, STOPS_MS);
    off = useComing.subscribe(look);
    look();
  });
  await forgetNeed(id).catch(() => undefined);
}
