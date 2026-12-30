// The words the devices page says about a device (ADR 0017): its kind, what it may do, how it stands, how
// long ago it was seen, and the private network's state. Every sentence through t(); the wire's own
// values (a name, an address) pass as they came.

import type { ConnectView, DeviceKind, Grant, LinkState, OverlayState, PeerView, PendingView, Presence } from "../../../lib/fleet";
import { parseStamp } from "../../../lib/time";
import { comma, dateFormat } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";

export const KIND_WORD: Readonly<Record<DeviceKind, MessageKey>> = {
  pc: "settings.devices.kind.pc",
  phone: "settings.devices.kind.phone",
};

/** The plain word for each grant, as a person reads it on a card and in a device's details. */
export const GRANT_WORD: Readonly<Record<Grant, MessageKey>> = {
  chat: "settings.devices.grant.chat",
  approve: "settings.devices.grant.approve",
  memory: "settings.devices.grant.memory",
  apps: "settings.devices.grant.apps",
  work: "settings.devices.grant.work",
};

/** A request that came without a code, or answers one that did, is told as connecting two computers. */
export function asksOf(row: PendingView, connect: ConnectView | undefined): "asks" | "asksBack" | "knocks" | "knocksBack" {
  if (!row.pair_back) return row.knock ? "knocks" : "asks";
  return row.knock || (connect?.state === "waiting_here" && connect.address === row.address) ? "knocksBack" : "asksBack";
}
export const asksWords = (row: PendingView, connect: ConnectView | undefined): string => t(`settings.devices.pending.${asksOf(row, connect)}`, { name: row.name });

const JOIN_WORD: Readonly<Record<string, MessageKey>> = {
  pending: "settings.devices.join.pending",
  claimed: "settings.devices.join.claimed",
  declined: "settings.devices.join.declined",
  expired: "settings.devices.join.expired",
};

/** Where this computer's own ask stands; a state this build does not know passes as the daemon said it. */
export function joinWords(state: string): string {
  const key = JOIN_WORD[state];
  return key ? t(key) : state;
}

const OVERLAY_WORD: Readonly<Record<OverlayState, MessageKey>> = {
  absent: "settings.devices.overlay.absent",
  logged_out: "settings.devices.overlay.logged_out",
  up: "settings.devices.overlay.up",
};

export const overlayWords = (state: OverlayState): string => t(OVERLAY_WORD[state]);

export const grantsWords = (grants: readonly Grant[]): string =>
  grants.length ? grants.map((g) => t(GRANT_WORD[g])).join(comma()) : t("settings.devices.f.nothing");

/**
 * How a peer stands: a presence, or what the link state says where a presence cannot: the other side
 * removed this device, no key has arrived, the last hello is too old. `none` is "not checked yet", and a
 * phone's.
 */
export type PeerStanding = Presence | "none" | "removed" | "keyless" | "stale";
export type Tone = "good" | "warn" | "bad" | undefined;

export const STANDING: Readonly<Record<PeerStanding, { word: MessageKey; tone: Tone; note?: MessageKey }>> = {
  online: { word: "settings.devices.st.online", tone: "good" },
  asleep: { word: "settings.devices.st.asleep", tone: undefined },
  unreachable: { word: "settings.devices.st.unreachable", tone: "warn" },
  none: { word: "settings.devices.st.none", tone: undefined },
  removed: { word: "settings.devices.st.removed", tone: "bad", note: "settings.devices.st.removed.note" },
  keyless: { word: "settings.devices.st.keyless", tone: "warn", note: "settings.devices.st.keyless.note" },
  stale: { word: "settings.devices.st.stale", tone: undefined, note: "settings.devices.st.stale.note" },
};

const LINK_STANDING: Readonly<Partial<Record<LinkState, PeerStanding>>> = {
  removed_there: "removed",
  awaiting_key: "keyless",
  stale: "stale",
};

export function standingOf(peer: PeerView): PeerStanding {
  const state = peer.link?.state;
  return (state && LINK_STANDING[state]) || peer.presence || "none";
}

/** "just now", "3 min ago", "2 h ago", "4 days ago", or the date; the raw string when unreadable. */
export function ago(raw: string | null | undefined, now: number): string {
  if (!raw) return t("settings.devices.never");
  const at = parseStamp(raw);
  if (at === null) return raw;
  const minutes = Math.round((now - at.getTime()) / 60_000);
  if (minutes < 1) return t("settings.devices.ago.now");
  if (minutes < 60) return t("settings.devices.ago.min", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("settings.devices.ago.hour", { n: hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t("settings.devices.ago.day", { n: days });
  return dateFormat({ day: "numeric", month: "short", year: "numeric" }).format(at);
}

/** The clock time in the reader's zone, `HH:MM`; the raw string when unreadable. */
export function clock(raw: string): string {
  const at = parseStamp(raw);
  if (at === null) return raw;
  return dateFormat({ hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
}


/** The node's caption: how it stands, in a few words. A phone is never probed, so it says when it was seen. */
export function presenceCaption(peer: PeerView, now: number): string {
  const when = peer.last_seen ? ago(peer.last_seen, now) : null;
  const standing = standingOf(peer);
  const word = t(STANDING[standing].word);
  switch (standing) {
    case "online":
    case "keyless":
      return word;
    case "none":
      return when ? t("settings.devices.seenAlone", { when }) : t("settings.devices.notSeenAlone");
    default:
      return t("settings.devices.caption", { word, seen: when ? t("settings.devices.seen", { when }) : t("settings.devices.notSeen") });
  }
}
