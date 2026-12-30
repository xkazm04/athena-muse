// A twin's setup conversation and its dress rehearsal, as streams. What the person says to her
// (`POST /twins/{id}/say`) shows in Athena's one voice, her words typed as they stream; the twin is read
// again when she is done, so its pieces, her next question and its coverage are the daemon's. The
// rehearsal (`POST /twins/{id}/rehearse`) plays the whole conversation on the Notion practice page; each
// turn shows as it comes, then the twin is read again with the rehearsal kept on it.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { MissionState, MissionTurn, TwinSayBody } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { beginTurn, endTurn, turnDoing, turnSimulated, turnText } from "../shell/words";
import { idIn, loadPage, loadTwin, useTwinsData } from "./store";

interface Converse {
  /** The twin she is talking about now. */
  twinId: string | null;
  busy: boolean;
  /** Why her last answer stopped, in the daemon's words. */
  problem: string;
  /** What was said when it stopped, to say again. */
  failed: { body: TwinSayBody; words: string } | null;
}

export const useConverse = create<Converse>()(() => ({ twinId: null, busy: false, problem: "", failed: null }));

/** Says `body` to her about the twin; `words` is what shows as the person's line. */
export async function sayToTwin(id: string, body: TwinSayBody, words: string): Promise<void> {
  if (useConverse.getState().busy) return;
  useConverse.setState({ twinId: id, busy: true, problem: "", failed: null });
  beginTurn(words);
  let problem = "";
  try {
    await api.twinSay(id, body, (e) => {
      if (e.type === "start") turnSimulated(e.simulated);
      else if (e.type === "text") turnText(e.delta);
      else if (e.type === "tool") turnDoing(e.label);
      else if (e.type === "error") problem = e.reason;
    });
  } catch (e) {
    problem = reasonOf(e, t("twins.problem.unreachable"));
  }
  endTurn(problem || undefined);
  await loadTwin(id);
  useConverse.setState({ busy: false, problem, failed: problem ? { body, words } : null });
}

/** Begins with a twin that was signed for: she asks her first question once somebody has said a word to her. */
export function beginSetup(id: string): void {
  const words = t("twins.setup.begin");
  void sayToTwin(id, { text: words }, words);
}

/** A twin was just signed for: its setup opens in the project, with her first question. */
export async function openSetup(space: string, id?: string): Promise<void> {
  useMain.getState().navigate({ view: "twin", space });
  if (!id) await loadPage();
  const made = id ?? idIn(useTwinsData.getState(), space);
  if (made) beginSetup(made);
}

interface Rehearsal {
  twinId: string | null;
  running: boolean;
  goal: string;
  turns: MissionTurn[];
  outcome: MissionState | null;
  problem: string;
}

export const useRehearsal = create<Rehearsal>()(() => ({ twinId: null, running: false, goal: "", turns: [], outcome: null, problem: "" }));

export async function rehearse(id: string, goal: string): Promise<void> {
  if (useRehearsal.getState().running) return;
  useRehearsal.setState({ twinId: id, running: true, goal, turns: [], outcome: null, problem: "" });
  try {
    await api.twinRehearse(id, goal, (e) => {
      if (e.type === "turn") useRehearsal.setState((s) => ({ turns: [...s.turns.filter((x) => x.id !== e.turn.id), e.turn] }));
      else if (e.type === "outcome") useRehearsal.setState({ outcome: e.state });
      else if (e.type === "error") useRehearsal.setState({ problem: e.reason });
    });
  } catch (e) {
    useRehearsal.setState({ problem: reasonOf(e, t("twins.problem.unreachable")) });
  }
  await loadTwin(id);
  useRehearsal.setState({ running: false });
}

export function resetConverse(): void {
  useConverse.setState({ twinId: null, busy: false, problem: "", failed: null });
  useRehearsal.setState({ twinId: null, running: false, goal: "", turns: [], outcome: null, problem: "" });
}
