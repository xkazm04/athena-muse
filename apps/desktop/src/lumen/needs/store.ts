// The needs not kept yet (docs/features/needs.md): the quiet list, a need's first words on their way to
// its page, keeping or forgetting one, and the person's words in one question's thread of its decision
// panel. A need is no project, so it is in none of the window's lists;
// the list is read again whenever the projects are, which is what a change to any space does.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { NeedKeepBody, ShapeAsk, SpaceSummary } from "../../lib/contract";
import { joined } from "../../lib/joined";
import { reasonOf, useMain, type MainState } from "../../main/store";
import { kept } from "../../lib/kept";
import { perFrame } from "../../lib/perFrame";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { resetTurn, useTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import type { Saying } from "./Decision";

interface NeedsState {
  needs: SpaceSummary[];
  load: "idle" | "reading" | "ready" | "problem";
  problem: string;
  /** A need's first words, waiting for its page to ask them: the page stands before she answers. */
  first: { id: string; text: string } | null;
}

export const useNeeds = create<NeedsState>()(() => ({ needs: [], load: "idle", problem: "", first: null }));

export function loadNeeds(): Promise<void> {
  return joined("needs", async () => {
    if (useNeeds.getState().load !== "ready") useNeeds.setState({ load: "reading", problem: "" });
    try {
      const list = await api.needs();
      useNeeds.setState({ needs: kept(useNeeds.getState().needs, list?.needs ?? [], (n) => n.id), load: "ready", problem: "" });
    } catch (e) {
      useNeeds.setState({ load: "problem", problem: reasonOf(e, t("once.list.problem")) });
    }
  });
}

/** Whether what is on screen is drawn from the needs: Home, Athena's page, which names them, and a page that may be a need's own. */
const shown = ({ route, spaces }: MainState): boolean =>
  route.view === "home" || route.view === "athena" || (route.view === "lumen" && !!route.id && !spaces.some((s) => s.id === route.id));

/** Something changed the needs while nothing on screen was drawn from them: they are read when it is. */
let behind = false;

// A turn in a need, a keep, a sweep: the needs follow, once they are on screen. The projects read for the
// first time are no change: the needs are being read beside them.
useMain.subscribe((state, before) => {
  if (state.needsRev !== before.needsRev && before.spacesLoad === "ready" && useNeeds.getState().load !== "idle") behind = true;
  if (!behind || !shown(state)) return;
  behind = false;
  void loadNeeds();
});

// The look a need's outline chose (ADR NEXT-e) is worn at once: its summary takes it before the list is
// read again, so the frame that reads `character` changes while the parts are still being built.
useTurn.subscribe((state, before) => {
  const look = state.look;
  if (!look || look === before.look) return;
  const needs = useNeeds.getState().needs;
  if (needs.some((n) => n.id === look.spaceId)) useNeeds.setState({ needs: needs.map((n) => (n.id === look.spaceId ? { ...n, character: look.character } : n)) });
});

/** Makes a need of the person's words and answers its id. `title`: what it is about, when the words hold more
 *  than that. Throws the daemon's words. */
export async function makeNeed(text: string, title?: string): Promise<string> {
  const { need } = await api.startNeed({ text, ...(title === undefined ? {} : { title }) });
  useNeeds.setState({ needs: [need, ...useNeeds.getState().needs] });
  return need.id;
}

/** Opens the page of a need that was just made: it asks these words, or none when they were asked there already. */
export function openNeed(id: string, text: string | null): void {
  useNeeds.setState({ first: text === null ? null : { id, text } });
  useMain.getState().navigate({ view: "lumen", id, phase: null });
}

/** Starts a need from the person's words and opens its page. */
export async function startNeed(text: string): Promise<void> {
  openNeed(await makeNeed(text), text);
}

/** The words this need's page has yet to ask, once. */
export function takeFirst(id: string): string | null {
  const first = useNeeds.getState().first;
  if (!first || first.id !== id) return null;
  useNeeds.setState({ first: null });
  return first.text;
}

const without = (id: string) => useNeeds.getState().needs.filter((n) => n.id !== id);

/** Makes a need a project; its page stays where it is, now the project's. */
export async function keepNeed(id: string, life: NeedKeepBody["life"]): Promise<void> {
  await api.keepNeed(id, { life });
  // The parts of her reply now stand on the project's report: the reply's own panels step aside.
  if (useTurn.getState().spaceId === id) useTurn.setState({ blocks: [], recalled: [] });
  await useMain.getState().loadSpaces();
  useNeeds.setState({ needs: without(id) });
}

/** Erases a need now. `leave` goes home first from its own page, which is about to be gone. */
export async function forgetNeed(id: string, { leave = false }: { leave?: boolean } = {}): Promise<void> {
  await api.forgetNeed(id);
  // Its words leave the screen with it: a reply still standing would quote what was just erased.
  if (useTurn.getState().spaceId === id) {
    resetTurn();
    resetVoice();
  }
  if (useDecision.getState().spaceId === id) resetDecision();
  if (leave) useMain.getState().navigate({ view: "home" });
  useNeeds.setState({ needs: without(id) });
}

/** Whole days until a need is forgotten, at least one while it is still here. */
export function daysLeft(need: SpaceSummary, now: Date = new Date()): number {
  const left = need.expires ? Date.parse(need.expires) - now.getTime() : 0;
  return Math.max(1, Math.ceil(left / 86_400_000));
}

export function resetNeeds(): void {
  behind = false;
  useNeeds.setState({ needs: [], load: "idle", problem: "", first: null });
  resetDecision();
}

// A question's own thread in the decision panel (ADR NEXT-m).

interface DecisionState {
  /** The need the last word was said in. */
  spaceId: string;
  /** The question talked about now, or last: the person's words and her reply as it streams. */
  saying: Saying | null;
  /** The panel's questions as her reply changed them, until the page reads what it kept. */
  asks: ShapeAsk[] | null;
  /** Counts the words said that ended: the page reads itself again after each. */
  n: number;
}

export const useDecision = create<DecisionState>()(() => ({ spaceId: "", saying: null, asks: null, n: 0 }));

let sayCtl: AbortController | null = null;

/** The person's words about one question (POST /spaces/{id}/asks/{ask_id}/say): her short reply streams
 *  into its thread, and a `shape` changes that question's options; the page reads itself again after. */
export async function sayAbout(spaceId: string, ask: ShapeAsk, text: string): Promise<void> {
  sayCtl?.abort();
  const ctl = new AbortController();
  sayCtl = ctl;
  const now = (patch: Partial<Saying>) => {
    const was = useDecision.getState().saying;
    if (was && !ctl.signal.aborted) useDecision.setState({ saying: { ...was, ...patch } });
  };
  useDecision.setState({ spaceId, saying: { askId: ask.id, said: text, reply: "", running: true, problem: "" }, asks: null });
  let reply = "";
  const words = perFrame(() => now({ reply }));
  try {
    await api.askSay(
      spaceId,
      ask.id,
      text,
      (e) => {
        if (ctl.signal.aborted) return;
        if (e.type === "text") {
          reply += e.delta;
          words.ask();
          return;
        }
        words.flush();
        if (e.type === "shape") useDecision.setState({ asks: e.asks });
        else if (e.type === "error") now({ problem: said(e.reason, e.reason_code) });
      },
      ctl.signal,
    );
  } catch (e) {
    if (!ctl.signal.aborted) now({ problem: reasonOf(e, t("decision.say.problem")) });
  } finally {
    words.flush();
    if (sayCtl === ctl) {
      sayCtl = null;
      now({ running: false });
      useDecision.setState({ n: useDecision.getState().n + 1 });
    }
  }
}

export function resetDecision(): void {
  sayCtl?.abort();
  sayCtl = null;
  useDecision.setState({ spaceId: "", saying: null, asks: null, n: 0 });
}
