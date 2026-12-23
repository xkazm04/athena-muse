// The needs not kept yet (docs/features/needs.md): the quiet list, a need's first words on their way to
// its page, and keeping or forgetting one. A need is no project, so it is in none of the window's lists;
// the list is read again whenever the projects are, which is what a change to any space does.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { NeedKeepBody, SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { resetTurn, useTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";

interface NeedsState {
  needs: SpaceSummary[];
  load: "idle" | "reading" | "ready" | "problem";
  problem: string;
  /** A need's first words, waiting for its page to ask them: the page stands before she answers. */
  first: { id: string; text: string } | null;
}

export const useNeeds = create<NeedsState>()(() => ({ needs: [], load: "idle", problem: "", first: null }));

export async function loadNeeds(): Promise<void> {
  if (useNeeds.getState().load !== "ready") useNeeds.setState({ load: "reading", problem: "" });
  try {
    const list = await api.needs();
    useNeeds.setState({ needs: list?.needs ?? [], load: "ready", problem: "" });
  } catch (e) {
    useNeeds.setState({ load: "problem", problem: reasonOf(e, t("once.list.problem")) });
  }
}

// A space changed (a turn, a keep, a sweep): the store reads the projects again, and the needs follow.
useMain.subscribe((state, before) => {
  if (state.spaces !== before.spaces && useNeeds.getState().load !== "idle") void loadNeeds();
});

// The look a need's outline chose (ADR NEXT-e) is worn at once: its summary takes it before the list is
// read again, so the frame that reads `character` changes while the parts are still being built.
useTurn.subscribe((state, before) => {
  const look = state.look;
  if (!look || look === before.look) return;
  const needs = useNeeds.getState().needs;
  if (needs.some((n) => n.id === look.spaceId)) useNeeds.setState({ needs: needs.map((n) => (n.id === look.spaceId ? { ...n, character: look.character } : n)) });
});

/** Starts a need from the person's words and opens its page, which asks them. Throws the daemon's words. */
export async function startNeed(text: string): Promise<void> {
  const { need } = await api.startNeed({ text });
  useNeeds.setState({ needs: [need, ...useNeeds.getState().needs], first: { id: need.id, text } });
  useMain.getState().navigate({ view: "lumen", id: need.id, phase: null });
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
  if (leave) useMain.getState().navigate({ view: "home" });
  useNeeds.setState({ needs: without(id) });
}

/** Whole days until a need is forgotten, at least one while it is still here. */
export function daysLeft(need: SpaceSummary, now: Date = new Date()): number {
  const left = need.expires ? Date.parse(need.expires) - now.getTime() : 0;
  return Math.max(1, Math.ceil(left / 86_400_000));
}

export function resetNeeds(): void {
  useNeeds.setState({ needs: [], load: "idle", problem: "", first: null });
}
