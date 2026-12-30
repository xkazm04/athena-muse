// Connecting two computers of one person (ADR 0201), in words: where it stands, and the one next step there is.
// Read from the mirror and the last refusal alone, so the page Devices and Settings say the same and a test draws every
// state from a fixture. The daemon does the asking; nothing here approves.

import { WIRE, type CheckLine, type CheckWhat, type ConnectChoice, type ConnectView, type DevicesView, type PeerView } from "../../../lib/fleet";
import { said } from "../../locale/said";
import { t, type MessageKey } from "../../locale/t";
import type { DevicesState } from "./store";
import { clock, standingOf } from "./words";

/** What the one button does: ask (the one that is on, or the same one again), set the private network up with her, or
 *  try the connection. */
export type Next = "connect" | "again" | "setup" | "check";

export interface Connecting {
  at: "idle" | "no_network" | "signed_out" | "nobody" | "choose" | "already" | ConnectView["state"];
  title: string;
  hint: string;
  /** The next step and its words; none where the person waits, chooses, or answers the request itself. */
  next: { act: Next; label: string } | null;
  /** The computers there are to choose from. */
  choices: readonly ConnectChoice[];
  /** It asks now: it can be told to stop. */
  live: boolean;
  /** The other computer's address, where the same one is asked again. */
  address?: string;
  peerId?: string;
}

const LIVE: readonly ConnectView["state"][] = ["asking", "waiting_there", "waiting_here"];
export const isLive = (connect: ConnectView | undefined): boolean => !!connect && LIVE.includes(connect.state);

const computers = (view: DevicesView | null) => (view?.peers ?? []).filter((p) => p.kind === "pc");

export function connectingOf({ view, refusal, checks }: Pick<DevicesState, "view" | "refusal" | "checks">): Connecting {
  const connect = view?.connect;
  const say = (at: Connecting["at"], next: Connecting["next"], more: Partial<Connecting> = {}, slots: Record<string, string> = {}): Connecting => ({
    at,
    title: t(`settings.devices.connect.${at}` as MessageKey, slots),
    hint: t(`settings.devices.connect.${at}.hint` as MessageKey, slots),
    next,
    choices: [],
    live: false,
    ...more,
  });
  const ask = (key: MessageKey, act: Next = "connect") => ({ act, label: t(key) });
  const first = ask(computers(view).length ? "settings.devices.connect.another" : "settings.devices.connect.first");
  const setup = ask("settings.devices.connect.setup", "setup");

  if (connect && isLive(connect)) return say(connect.state, null, { live: true, address: connect.address }, { name: connect.name, time: clock(connect.expires_at) });
  switch (refusal?.error) {
    case "overlay_absent":
      return say("no_network", setup);
    case "overlay_logged_out":
      return say("signed_out", setup);
    case "no_other_computer":
      return say("nobody", ask("settings.devices.connect.retry"));
    case "choose_computer":
      return say("choose", null, { choices: refusal.choices });
    case "already_connected":
      return say("already", ask("settings.devices.connect.another"));
  }
  if (view && view.overlay.state !== "up") return say(view.overlay.state === "absent" ? "no_network" : "signed_out", setup);
  if (!connect) return say("idle", first);

  const { name, address, peer_id: peerId } = connect;
  const again = ask("settings.devices.connect.again", "again");
  if (connect.state === "connected") {
    // removed since: there is nothing connected to tell of
    if (!computers(view).some((p) => p.peer_id === peerId)) return say("idle", first);
    // once it was tried, the next thing is another computer
    return say("connected", checks[peerId!] ? first : ask("settings.devices.check", "check"), { peerId }, { name });
  }
  if (connect.state === "wire_mismatch") {
    const title = connect.older && t(`settings.devices.connect.older.${connect.older}`, { name });
    return say("wire_mismatch", again, title ? { address, title } : { address }, { name });
  }
  return say(connect.state, again, { address }, { name });
}

/** Whether a connected computer runs an Athena from another time. One that has not said hello lately says nothing of it. */
export function buildWords(peer: PeerView): string | null {
  if (peer.kind !== "pc" || (peer.wire === undefined && standingOf(peer) !== "online") || peer.wire === WIRE) return null;
  return t(peer.wire !== undefined && peer.wire > WIRE ? "settings.devices.build.newer" : "settings.devices.build.older", { name: peer.name });
}

const CHECKED: Readonly<Record<CheckWhat, MessageKey>> = {
  hello_out: "settings.devices.check.hello_out",
  hello_back: "settings.devices.check.hello_back",
  build: "settings.devices.check.build",
  memory: "settings.devices.check.memory",
  message: "settings.devices.check.message",
  apps: "settings.devices.check.apps",
  work: "settings.devices.check.work",
};
export const checkedWords = (what: CheckWhat, name: string): string => (CHECKED[what] ? t(CHECKED[what], { name }) : what);

/** Why, or a note, in the reader's words. */
export const reasonWords = (line: CheckLine): string | null => (line.reason ? said(line.reason, line.reason_code) : null);

export const CHECK_STATE: Readonly<Record<CheckLine["state"], { word: MessageKey; tone: "good" | "bad" | undefined }>> = {
  works: { word: "settings.devices.check.works", tone: "good" },
  failed: { word: "settings.devices.check.failed", tone: "bad" },
  not_ready: { word: "settings.devices.check.not_ready", tone: undefined },
};
