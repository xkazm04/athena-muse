// The conversation outside any project in this window (docs/features/partner.md): what the daemon kept of it,
// read again whenever it says something changed; what an exchange was about, corrected by the person; what
// she offers to begin, begun once; and the day's opening, asked for when the person comes to Home.

import { create } from "zustand";
import * as api from "../../lib/api";
import { CORE, type BeginPart, type Focus, type Turn } from "../../lib/contract";
import { joined } from "../../lib/joined";
import { reasonOf, useMain } from "../../main/store";
import { readBuildUp, startBuildUp } from "../journey/session";
import { t } from "../locale/t";
import { startNeed } from "../needs/store";
import { usePop } from "../shell/state";
import { resetTalk, useTalk } from "./live";
import { isKept, sameFocus, spokeFirst } from "./model";

interface PartnerState {
  /** What the daemon kept, oldest first. */
  turns: Turn[];
  load: "idle" | "reading" | "ready" | "problem";
  problem: string;
  /** What the person just said an exchange was about, by her reply's id, until the daemon answered. */
  moving: Record<string, Focus>;
  /** Why the daemon did not take it, by her reply's id. */
  refused: Record<string, string>;
  /** What was begun from a reply, by its id. */
  begun: Record<string, "starting" | "begun">;
  /** Why it could not begin, by her reply's id. */
  unbegun: Record<string, string>;
  /** Which chip's choices are open: her reply's id, or "head" for the one at the head of the thread. */
  asking: string | null;
  /** The last line she said first while this window was open: the day's opening, a line during the day. A page that
   *  shows no thread hangs it up (home/Reply.tsx). */
  first: string | null;
}

const EMPTY: PartnerState = { turns: [], load: "idle", problem: "", moving: {}, refused: {}, begun: {}, unbegun: {}, asking: null, first: null };

export const usePartner = create<PartnerState>()(() => ({ ...EMPTY }));

const without = <T>(of: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(of).filter(([k]) => k !== id));

/** A line the daemon answered with, not in a read that was already on its way. */
let late: Turn | null = null;

/** Reads the conversation; a refresh keeps the last one on screen, and says beside it why it failed. */
export function loadTalk(): Promise<void> {
  return joined("partner", async () => {
    if (!usePartner.getState().turns.length) usePartner.setState({ load: "reading", problem: "" });
    try {
      const read = (await api.conversation(CORE)) ?? [];
      if (late && read.some((x) => x.id === late?.id)) late = null;
      const { load, turns: before } = usePartner.getState();
      // what stood there when it was first read is no news
      const news = load === "ready" ? read.filter((x) => spokeFirst(x) && !before.some((y) => y.id === x.id)).pop() : undefined;
      usePartner.setState({ turns: late ? [...read, late] : read, load: "ready", problem: "", ...(news ? { first: news.id } : {}) });
    } catch (e) {
      usePartner.setState({ load: "problem", problem: reasonOf(e, t("partner.problem")) });
    }
  });
}

// A turn of it ended (here, in the small window or on a phone), a line was added outside a turn, or events
// were missed: it is read again, once somebody looked at it at all.
useMain.subscribe((state, before) => {
  if (usePartner.getState().load === "idle") return;
  const ended = state.turnDone !== before.turnDone && state.turnDone.space === CORE;
  if (ended || state.partnerRev !== before.partnerRev || state.resynced !== before.resynced) void loadTalk();
});

// A newer question took the place of a reply that was not kept yet: what came of it is read from the daemon.
useTalk.subscribe(({ talk }, { talk: before }) => {
  const { load, turns } = usePartner.getState();
  if (before && talk?.n !== before.n && load !== "idle" && !isKept(turns, before)) void loadTalk();
});

/** The person came to Home: the day's opening, if there is one to say. It says nothing of a failure: nobody
 *  asked for it. */
export async function openDay(): Promise<void> {
  try {
    const turn = (await api.openDay())?.turn;
    if (!turn || usePartner.getState().turns.some((x) => x.id === turn.id)) return;
    late = turn;
    usePartner.setState((s) => ({ first: turn.id, ...(s.load === "ready" ? { turns: [...s.turns, turn] } : {}) }));
  } catch {
    // the thread stands without it
  }
}

/** The person says what an exchange was about. It shows at once; refused, what it was stands again. */
export async function sayAbout(replyId: string, focus: Focus): Promise<void> {
  const { turns, moving } = usePartner.getState();
  const reply = turns.find((x) => x.id === replyId);
  if (!reply || moving[replyId] || sameFocus(reply.focus, focus)) return;
  usePartner.setState((s) => ({ moving: { ...s.moving, [replyId]: focus }, refused: without(s.refused, replyId) }));
  try {
    const now = (await api.setPartnerFocus(replyId, focus))?.focus ?? focus;
    // both turns of the exchange say it, as the daemon keeps them
    usePartner.setState((s) => ({ turns: s.turns.map((x) => (x.id === replyId || x.id === reply.answers ? { ...x, focus: now } : x)) }));
  } catch (e) {
    usePartner.setState((s) => ({ refused: { ...s.refused, [replyId]: reasonOf(e, t("partner.about.problem")) } }));
  }
  usePartner.setState((s) => ({ moving: without(s.moving, replyId) }));
}

/** Opens the choices of what an exchange was about at one chip, or closes them when they are open there. */
export function askAbout(at: string): void {
  const open = usePop.getState().open === "about" && usePartner.getState().asking === at;
  usePartner.setState({ asking: at });
  usePop.setState({ open: open ? null : "about" });
}

/** Where a project starts from a sentence: the build-up's questions, with the sentence already in it. The
 *  one place in this conversation that knows. */
async function startProject(sentence: string): Promise<void> {
  const b = await startBuildUp(sentence);
  useMain.getState().navigate({ view: "buildup", id: b.id });
  void readBuildUp();
}

/** The person pressed what she offers to begin: once, and again only when it could not begin. */
export async function begin(replyId: string, { what, text }: BeginPart): Promise<void> {
  if (usePartner.getState().begun[replyId]) return;
  usePartner.setState((s) => ({ begun: { ...s.begun, [replyId]: "starting" }, unbegun: without(s.unbegun, replyId) }));
  try {
    await (what === "page" ? startNeed(text) : startProject(text));
    usePartner.setState((s) => ({ begun: { ...s.begun, [replyId]: "begun" } }));
  } catch (e) {
    const why = reasonOf(e, t(what === "page" ? "partner.begin.page.problem" : "partner.begin.project.problem"));
    usePartner.setState((s) => ({ begun: without(s.begun, replyId), unbegun: { ...s.unbegun, [replyId]: why } }));
  }
}

export function resetPartner(): void {
  late = null;
  resetTalk();
  usePartner.setState({ ...EMPTY });
}
