// What Devices says (ADR NEXT-sp): the one sentence that matters now, the line under a device, and the facts of one.

import type { DevicesView } from "../../../lib/fleet";
import { parseStamp } from "../../../lib/time";
import { dateFormat } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { memoryWords } from "../../settings/devices/memory";
import { ago, standingOf } from "../../settings/devices/words";
import { type Device, type Form, isLit, roomOf, waitsForYou } from "./model";

/** One sentence about all of them. `yours`: it is about something the person has to do. */
export function headOf(all: readonly Device[]): { text: string; yours: boolean } {
  const first = all[0];
  if (first?.standing === "asking") return { text: t(first.pending?.pair_back ? "devices.say.asksBack" : "devices.say.asks", { name: first.name }), yours: true };
  if (first?.standing === "needs") return { text: t("devices.say.needs", { name: first.name }), yours: true };
  if (all.length < 2) return { text: t("devices.say.alone"), yours: false };
  return { text: t("devices.say.here", { n: all.filter(isLit).length, all: all.length }), yours: false };
}

/** So many more wait for the person after the first. */
export const othersWait = (all: readonly Device[]): number => Math.max(0, all.filter(waitsForYou).length - 1);

export function lineOf(d: Device, now: number): string {
  const when = d.seen ? ago(d.seen, now) : null;
  switch (d.standing) {
    case "asking":
      return t("devices.is.asking");
    case "needs":
      return t(d.peer && standingOf(d.peer) === "removed" ? "devices.is.removed" : "devices.is.keyless");
    case "self":
      return t("devices.is.self");
    case "here":
      return t(d.kind === "phone" ? "devices.is.open" : "devices.is.here");
    case "unknown":
      return t("devices.is.unknown");
    case "asleep":
      return when ? t("devices.is.asleep", { when }) : t("devices.is.never");
    case "away":
      return when ? t(d.kind === "phone" ? "devices.is.phone" : "devices.is.away", { when }) : t("devices.is.never");
  }
}

/** What to do about one that lost its way. */
export const needsWords = (d: Device): string => t(d.peer && standingOf(d.peer) === "removed" ? "devices.needs.removed" : "devices.needs.keyless");

export function roomWords(d: Device): string {
  const room = roomOf(d);
  if (room === null) return t("devices.room.phone");
  if (room !== "ok") return t(`devices.room.${room}`);
  return d.vitals && d.vitals.slots > 0 ? t("devices.room.ok", { n: d.vitals.slots }) : t("devices.room.some");
}

export function shareWords(d: Device, now: number): string {
  if (d.standing === "self") return t("devices.share.self");
  if (d.kind === "phone" || !d.peer) return t("devices.share.phone");
  if (!d.peer.grants.includes("memory")) return t("devices.share.not");
  const words = memoryWords(d.peer, now);
  if (!words) return t("devices.share.soon");
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

export function sinceWords(d: Device): string | null {
  const at = d.peer ? parseStamp(d.peer.created) : null;
  return at ? t("devices.since", { date: dateFormat({ day: "numeric", month: "long", year: "numeric" }).format(at) }) : null;
}

const STEPS = ["install_overlay", "overlay_login", "firewall_allow", "open_pairing"];
export const stepWords = (tool: string): string => t((STEPS.includes(tool) ? `devices.add.step.${tool}` : "devices.add.step.other") as MessageKey);

/** The form a device of a kind is drawn as before it is there. */
export const comesAs = (kind: "phone" | "pc"): Form => (kind === "phone" ? "phone" : "laptop");

/** This computer's address on the private network, for the other one to type; null while nothing listens. */
export const addressHere = (view: DevicesView | null): string | null => (view?.listener.up ? view.listener.address : null);
