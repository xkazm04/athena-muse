// What the bar at home reads (ADR 0118): the ways she can think on all of the person's computers, and which friends are
// there. Each is read when it is shown, again when the window's own event stream says it moved, and once a minute while
// somebody could see it. Friends are asked besides, as often as the daemon says, because nobody else would.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { FriendsAnswer, UsageAcross } from "../../lib/contract";
import { alike } from "../../lib/kept";
import { createMirror, type Mirror } from "../../lib/mirror";
import { useMain } from "../../main/store";
import { useDevices } from "../settings/devices/store";

const MINUTE_MS = 60_000;
/** As often as this computer looks at the person's others. */
const LOOK_MS = 30_000;

export interface AroundState {
  ways: UsageAcross | null;
  /** The last reading of the ways failed: they stand as they were. */
  waysOld: boolean;
  friends: FriendsAnswer | null;
  /** The friends were asked since the window opened. Before that, nobody online means nothing. */
  asked: boolean;
}

const NONE: AroundState = { ways: null, waysOld: false, friends: null, asked: false };
export const useAround = create<AroundState>()(() => ({ ...NONE }));

/** Follows one of the main store's counters: it moves with the daemon's events. */
const counted = (of: "waysRev" | "friendsRev") => () => (moved: () => void) => useMain.subscribe((s, was) => s[of] !== was[of] && moved());

const ways = createMirror<UsageAcross>({
  read: () => api.usageAcross(),
  apply: (answer) => useAround.setState((s) => ({ ways: alike(s.ways, answer), waysOld: false })),
  onFail: () => useAround.setState({ waysOld: true }),
  now: () => Date.now(),
  rereadMinMs: 5000,
  follow: counted("waysRev"),
});

const friends = createMirror<FriendsAnswer>({
  read: () => api.friends(),
  apply: (answer) => useAround.setState((s) => ({ friends: alike(s.friends, answer) })),
  onFail: () => undefined, // who was there a moment ago is told by the next answer
  now: () => Date.now(),
  rereadMinMs: 5000,
  follow: counted("friendsRev"),
});

/** `again` every so often while the window can be seen, and at once when it comes back. */
function whileSeen(again: () => void, everyMs: () => number): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const round = () => {
    timer = setTimeout(() => {
      if (!document.hidden) again();
      round();
    }, everyMs());
  };
  const back = () => !document.hidden && again();
  round();
  document.addEventListener("visibilitychange", back);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", back);
  };
}

const both = (one: () => void, two: () => void) => () => {
  one();
  two();
};

const follow = (mirror: Mirror, again: () => void, everyMs: () => number): (() => void) => both(mirror.hold(), whileSeen(again, everyMs));

/** The ways, until it is let go. */
export const followWays = (): (() => void) => follow(ways, ways.nudge, () => MINUTE_MS);

/** The person's devices. They stand in Settings' own store, which follows a stream of its own while its page is open.
 *  Here they are read again as often as they are looked at, and when one that thinks came or went. */
export function followDevices(): () => void {
  const load = () => void useDevices.getState().load();
  load();
  return both(counted("waysRev")()(load), whileSeen(load, () => LOOK_MS));
}

/** Reads every plan of this computer again, then the ways. */
export async function readAgain(): Promise<void> {
  await api.refreshUsage();
  await ways.refresh();
}

/** Asks the friends whether they are there. With nobody to ask, nothing is asked. */
export async function askFriends(): Promise<void> {
  if (!useAround.getState().friends?.items.length) return;
  try {
    await api.askFriends();
  } catch {
    return; // asked again in a minute
  }
  await friends.refresh();
  useAround.setState({ asked: true });
}

/** The friends, until it is let go: who they are first, then who of them is there. */
export function followFriends(): () => void {
  const stop = follow(friends, () => void askFriends(), () => (useAround.getState().friends?.every_s ?? 60) * 1000);
  let here = true;
  void friends.load().then(() => (here ? askFriends() : undefined));
  return both(stop, () => (here = false));
}

/** For tests: as at the start of the window. */
export function resetAround(): void {
  ways.reset();
  friends.reset();
  useAround.setState({ ...NONE });
}
