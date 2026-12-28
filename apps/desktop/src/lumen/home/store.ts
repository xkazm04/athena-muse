// What Home reads (GET /home), and since when (ADR 0117). The person was here last at one moment, kept on this
// computer; what came after it is news. That moment moves on with a hand or a key on any page, so a night with the window
// open is a night they were away and an hour inside a project is not; and it moves on only once Home has shown them what
// came before, so nothing is passed over that they were never told.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { HomeView } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { type Route, routeSpace } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { useHomeKind } from "./kind";

const KEY = "athena.home.seen";
/** Nobody touched anything for so long: they are away. */
export const AWAY_MS = 30 * 60_000;
/** The moment is written down at most so often while they are here. */
const NOTES_MS = 30_000;
/** Several things that changed at once are read once. */
const SOON_MS = 350;

export interface HomeState {
  view: HomeView | null;
  load: "idle" | "loading" | "ready" | "problem";
  problem: string;
  /** The last moment they were here before this visit; null on their first. */
  seen: number | null;
  /** When they left each place they were in on this visit: what came there until then they have seen. */
  looked: Looked;
}
export type Looked = Readonly<Record<string, number>>;
/** In `looked`, beside the places: when they last read what she answered outside any project. The rest of what belongs to
 *  no project is not read with it. */
export const TALK = "talk";

const NONE: HomeState = { view: null, load: "idle", problem: "", seen: null, looked: {} };
export const useHome = create<HomeState>()(() => ({ ...NONE }));

/** The place a page is about, as the daemon names it: a project, a need, or "" for what belongs to none of them. */
const placeOn = (route: Route): string | undefined => (route.view === "athena" ? "" : routeSpace(route));

useMain.subscribe((s, was) => {
  if (s.route === was.route) return;
  const id = placeOn(was.route);
  if (id !== undefined && id !== placeOn(s.route)) useHome.setState(({ looked }) => ({ looked: { ...looked, [id]: Date.now() } }));
});

/** What she answered them outside any project was read by now. */
export const talkRead = (): void => useHome.setState(({ looked }) => ({ looked: { ...looked, [TALK]: Date.now() } }));

function keptMoment(): number | null {
  try {
    const at = Number(window.localStorage.getItem(localKey(KEY)));
    return at > 0 ? at : null;
  } catch {
    return null;
  }
}
function keepMoment(at: number): void {
  try {
    window.localStorage.setItem(localKey(KEY), String(at));
  } catch {
    // storage blocked: what is new is what came in this session
  }
}

let begun = false;
/** When a hand or a key was last felt, on any page. */
let touched = 0;
let noted = 0;
/** Home has shown them what came while they were away. */
let told = false;

/** The window opens: what it was left with is read before anything moves it on. Nobody has to be there for that. */
function begin(): void {
  if (begun) return;
  begun = true;
  useHome.setState({ seen: keptMoment() });
}

function note(): void {
  if (!told || touched <= noted) return;
  noted = touched;
  keepMoment(touched);
}

/** A hand or a key: somebody is here. After they were away, what is new is what came meanwhile. */
export function here(now: number = Date.now()): void {
  begin();
  if (told && touched && now - touched > AWAY_MS) {
    told = false;
    useHome.setState({ seen: touched, looked: {} });
  }
  touched = now;
  if (now - noted >= NOTES_MS) note();
}

/** Half a day: so much the dial shows. */
const DIAL_MS = 12 * 3_600_000;
let asked = 0;

/** Reads everything: what happened since they were last here, and half a day at least, because the dial shows so much. */
export async function loadHome(): Promise<void> {
  const mine = ++asked;
  if (!useHome.getState().view) useHome.setState({ load: "loading" });
  const now = Date.now();
  const { seen } = useHome.getState();
  const iso = (at: number) => new Date(at).toISOString();
  try {
    const view = await api.home(iso(Math.min(seen ?? now, now - DIAL_MS)), seen === null ? undefined : iso(seen));
    if (mine !== asked) return;
    useHome.setState({ view, load: "ready", problem: "" });
    // the corner reads it too, for what waits, and the page of panels tells none of it
    const shown = useMain.getState().route.view === "home" && useHomeKind.getState().kind !== "panels";
    if (shown && seen === useHome.getState().seen) told = true;
  } catch (e) {
    if (mine === asked) useHome.setState({ load: "problem", problem: reasonOf(e, t("home.problem")) });
  }
}

const HANDS = ["pointerdown", "pointermove", "wheel", "keydown"] as const;

/** Reads it again whenever something it tells has changed, and feels whether somebody is there, until it is let go. */
export function followHome(): () => void {
  begin();
  const hand = () => here();
  for (const what of HANDS) addEventListener(what, hand, { passive: true });
  let soon: ReturnType<typeof setTimeout> | undefined;
  const again = () => {
    clearTimeout(soon);
    soon = setTimeout(() => void loadHome(), SOON_MS);
  };
  void loadHome();
  const stop = useMain.subscribe((s, was) => {
    if (s.spaces !== was.spaces || s.waiting !== was.waiting || s.turnDone !== was.turnDone || s.buildupsRev !== was.buildupsRev || s.resynced !== was.resynced) again();
  });
  // they are back after they were away: other things are new now
  const returned = useHome.subscribe((s, was) => s.seen !== was.seen && again());
  const minute = setInterval(() => !document.hidden && again(), 60_000);
  const back = () => (document.hidden ? note() : again());
  document.addEventListener("visibilitychange", back);
  return () => {
    for (const what of HANDS) removeEventListener(what, hand);
    stop();
    returned();
    clearTimeout(soon);
    clearInterval(minute);
    document.removeEventListener("visibilitychange", back);
  };
}

/** For tests: as at the start of the window. */
export function resetHome(): void {
  touched = noted = 0;
  begun = told = false;
  asked += 1;
  useHome.setState({ ...NONE });
}
