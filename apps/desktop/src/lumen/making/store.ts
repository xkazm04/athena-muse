// An Athena being made, as the page has it (ADR 0192): read from the daemon, moved only through its routes, and drawn
// as it last answered, never an older one over a newer. Everything that takes time goes on there: whoever leaves and
// comes back, or looks from a second window, finds it as it is.

import { create } from "zustand";
import * as api from "../../lib/athenas";
import type { AppEvent, Making, MakingField } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { lumenRoute } from "../../main/route";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { reasonOf } from "../settings/reads";
import { placeOfStep, type PlaceId } from "./places";

/** What the person did, until the daemon has answered it. */
export type Move = "begin" | "say" | "choose" | "draw" | "bring" | "keep" | "alive" | "day" | "finish" | "undo" | "stop";

interface MakingState {
  id: string | null;
  making: Making | null;
  /** Why it could not be read. */
  problem: string;
  /** It is not there any more, or never was. */
  gone: boolean;
  /** Where the person looks, while that is not where the making stands. */
  at: PlaceId | null;
  move: Move | null;
  /** Why the last move was not taken. */
  refused: { move: Move; why: string } | null;
}

const NONE: MakingState = { id: null, making: null, problem: "", gone: false, at: null, move: null, refused: null };
export const useMaking = create<MakingState>()(() => ({ ...NONE }));

/** Grows with every making opened or left: what comes late for another one is dropped. */
let opened = 0;

/** A making that came. Of two with the same revision the later one counts: what is under way has no revision of its own. */
export function take(making: Making): void {
  useMaking.setState((s) => {
    if (s.id !== making.space_id || (s.making && making.rev < s.making.rev)) return s;
    // the making went on: so does whoever was looking back. Only from her first moment nobody is taken away
    const on = !!s.making && placeOfStep(s.making.step) !== placeOfStep(making.step);
    const woke = !!s.making && !s.making.card && !!making.card;
    return { making, problem: "", gone: false, ...(woke ? { at: "alive" as const } : on ? { at: null } : {}) };
  });
}

const isGone = (e: unknown): boolean => e instanceof DaemonError && e.error === "unknown_ref";

let reading: Promise<void> | null = null;
let again = false;

/** Reads it; asked for while a read is out, it reads once more after it. */
export function readMaking(): Promise<void> {
  again = true;
  reading ??= (async () => {
    while (again) {
      again = false;
      const { id } = useMaking.getState();
      const turn = opened;
      if (!id) break;
      try {
        const making = await api.making(id);
        if (turn === opened) take(making);
      } catch (e) {
        // what is drawn stays; the next event reads again
        if (turn !== opened) continue;
        if (isGone(e)) useMaking.setState({ gone: true, making: null });
        else if (!useMaking.getState().making) useMaking.setState({ problem: reasonOf(e, t("making.unread")) });
      }
    }
    reading = null;
  })();
  return reading;
}

export function openMaking(id: string): Promise<void> {
  if (useMaking.getState().id === id && useMaking.getState().making) return readMaking();
  opened += 1;
  useMaking.setState({ ...NONE, id });
  return readMaking();
}
export function closeMaking(): void {
  opened += 1;
  useMaking.setState({ ...NONE });
}

/** Reads again after an event, unless what is drawn is newer. */
export function onMakingEvent(e: AppEvent): void {
  const { id, making } = useMaking.getState();
  if (!id) return;
  if (e.type === "making_changed" && e.space_id === id && !(making && e.making_rev !== undefined && e.making_rev < making.rev)) void readMaking();
  if (e.type === "resync" || e.type === "athenas_changed" || e.type === "settings") void readMaking();
}

/** One move of the person's at a time. Answers whether it was taken; what was not says why. */
async function make(move: Move, run: (id: string) => Promise<Making>): Promise<boolean> {
  const { id, move: busy } = useMaking.getState();
  if (!id || busy) return false;
  const turn = opened;
  useMaking.setState({ move, refused: null });
  try {
    const making = await run(id);
    if (turn !== opened) return false;
    useMaking.setState({ move: null });
    take(making);
    return true;
  } catch (e) {
    if (turn !== opened) return false;
    useMaking.setState({ move: null, refused: { move, why: reasonOf(e, t("making.refused")) } });
    // it moved on without this window, or it is gone: what is there now is shown
    if (e instanceof DaemonError) void readMaking();
    return false;
  }
}

export const say = (words: string) => make("say", (id) => api.sayInMaking(id, { words }));
export const choose = (field: MakingField | "who", value: string) => make("choose", (id) => api.chooseInMaking(id, { field, value }));
export const draw = (body: { like?: string; wish?: string } = {}) => make("draw", (id) => api.drawInMaking(id, body));
export const bring = (picture: Blob, as?: "lids") => make("bring", (id) => api.bringPicture(id, picture, as));
export const keep = (picture_id: string) => make("keep", (id) => api.keepPicture(id, { picture_id }));
/** Keeps one while others are still on their way: the person has found theirs, so nothing more is drawn for it. */
export async function keepNow(picture_id: string): Promise<boolean> {
  const drawing = useMaking.getState().making?.doing?.what === "pictures";
  return (!drawing || (await stop())) && keep(picture_id);
}
export const alive = (made: Blob) => make("alive", (id) => api.bringAlive(id, made));
export const day = (want: boolean) => make("day", (id) => api.dayOfMaking(id, { want }));
export const finish = (name: string, line: string, wear: boolean) => make("finish", (id) => api.finishMaking(id, { name, wear, ...(line ? { line } : {}) }));
export const undo = () => make("undo", (id) => api.undoInMaking(id));
export const stop = () => make("stop", (id) => api.stopMaking(id));

export const goTo = (place: PlaceId): void =>
  useMaking.setState((s) => ({ at: s.making && placeOfStep(s.making.step) === place ? null : place, refused: null }));

/** The first answer at the door makes the project, and is said there. */
export async function begin(like: string | null, first: (id: string) => Promise<Making>): Promise<boolean> {
  if (useMaking.getState().move) return false;
  const turn = ++opened;
  useMaking.setState({ ...NONE, move: "begin" });
  try {
    const made = await api.startMaking({ recipe: "athena", ...(like ? { like } : {}) });
    if (turn !== opened) return true;
    useMaking.setState({ id: made.space_id, making: made });
    // it is there from here on: a first answer that is not taken is said again there
    try {
      take(await first(made.space_id));
    } catch (e) {
      useMaking.setState({ refused: { move: "say", why: reasonOf(e, t("making.refused")) } });
    }
    useMaking.setState({ move: null });
    await useMain.getState().loadSpaces();
    if (turn === opened) useMain.getState().navigate(lumenRoute(made.space_id));
    return true;
  } catch (e) {
    if (turn === opened) useMaking.setState({ ...NONE, refused: { move: "begin", why: reasonOf(e, t("making.refused")) } });
    return false;
  }
}

export function resetMaking(): void {
  closeMaking();
  reading = null;
  again = false;
}
