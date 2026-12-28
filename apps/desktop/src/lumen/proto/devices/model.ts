// What the three versions of Devices show (ADR NEXT-sp): every device as one thing with a form, a name and how it is,
// read from the mirror Settings keeps of `GET /devices`. Arithmetic only; the words are in words.ts.

import type { DeviceKind, DevicesView, Grant, PeerView, PendingView } from "../../../lib/fleet";
import { parseStamp } from "../../../lib/time";
import type { Room, Vitals } from "../../../lib/vitals";
import { isOn } from "../../around/model";
import { standingOf } from "../../settings/devices/words";

/** What it looks like. The daemon knows a computer from a phone and nothing more. */
export type Form = "laptop" | "desk" | "phone" | "tablet";
/**
 * How it is: it asks to be let in, it needs the person (the link broke, or its key never came), it is this computer,
 * it answers now, the network sees it and she sleeps there, it is off or somewhere else, or nobody has looked yet.
 */
export type Standing = "asking" | "needs" | "self" | "here" | "asleep" | "away" | "unknown";

export interface Device {
  key: string;
  name: string;
  kind: DeviceKind;
  form: Form;
  standing: Standing;
  /** When it was heard from last; null: never. */
  seen: string | null;
  peer?: PeerView;
  pending?: PendingView;
  vitals: Vitals | null;
}

const LAPTOP = /laptop|notebook|macbook|حاسوب محمول|محمول|لابتوب/i;
const TABLET = /tablet|\bipad\b|لوحي/i;

/** Judged by its name, and only where the name says it; a computer with a battery of its own is a laptop. */
export function formOf(kind: DeviceKind, name: string, vitals: Vitals | null = null): Form {
  if (kind === "phone") return TABLET.test(name) ? "tablet" : "phone";
  return LAPTOP.test(name) || typeof vitals?.battery_pct === "number" ? "laptop" : "desk";
}

/** How a paired device is. A phone is never asked: it is here while her page is open on it. */
export function standOf(peer: PeerView, now: number): Standing {
  if (peer.kind === "phone") return isOn(peer, now) ? "here" : "away";
  switch (standingOf(peer)) {
    case "online":
      return "here";
    case "removed":
    case "keyless":
      return "needs";
    case "asleep":
      return "asleep";
    case "unreachable":
    case "stale":
      return "away";
    default:
      return "unknown";
  }
}

const RANK: Readonly<Record<Standing, number>> = { asking: 0, needs: 1, self: 2, here: 3, asleep: 4, away: 5, unknown: 6 };
const timeOf = (raw: string | null) => (raw ? (parseStamp(raw)?.getTime() ?? 0) : 0);

/** All of them: what waits for the person first, then this computer, then what was heard from last. */
export function devicesOf(view: DevicesView | null, now: number): Device[] {
  if (!view) return [];
  const own = view.self.vitals ?? null;
  const all: Device[] = [
    ...view.pending.map((p): Device => ({ key: p.pairing_id, name: p.name, kind: p.kind, form: formOf(p.kind, p.name), standing: "asking", seen: null, pending: p, vitals: null })),
    { key: view.self.device_id, name: view.self.name, kind: "pc", form: formOf("pc", view.self.name, own), standing: "self", seen: null, vitals: own },
    ...view.peers.map((p): Device => ({ key: p.peer_id, name: p.name, kind: p.kind, form: formOf(p.kind, p.name, p.vitals), standing: standOf(p, now), seen: p.last_seen, peer: p, vitals: p.vitals ?? null })),
  ];
  return all.sort((a, b) => RANK[a.standing] - RANK[b.standing] || timeOf(b.seen) - timeOf(a.seen) || a.name.localeCompare(b.name));
}

/** What waits for the person's answer or act. */
export const waitsForYou = (d: Device): boolean => d.standing === "asking" || d.standing === "needs";
/** Her light is in it. */
export const isLit = (d: Device): boolean => d.standing === "self" || d.standing === "here";

/** What it may do with her here, in the order it is told: each thing there is, and whether it may. Null: this computer. */
export function mayOf(d: Device): { grant: Grant; may: boolean }[] | null {
  if (!d.peer) return null;
  // apps and memory are between computers
  const all: Grant[] = d.kind === "pc" ? ["chat", "approve", "memory", "apps"] : ["chat", "approve"];
  return all.map((grant) => ({ grant, may: d.peer!.grants.includes(grant) }));
}

/** Its room for work. `quiet`: it was measured once and is not heard now; a phone has none, since no work runs on it. */
export type RoomSaid = Room | "quiet" | "unknown" | null;
export function roomOf(d: Device): RoomSaid {
  if (d.kind === "phone") return null;
  if (d.vitals?.room) return d.vitals.room;
  return d.standing === "asleep" || d.standing === "away" ? "quiet" : "unknown";
}

/** Millimetres, about: the height and width of each form as it stands on the line. */
export const SIZE: Readonly<Record<Form, { w: number; h: number }>> = {
  desk: { w: 540, h: 430 },
  laptop: { w: 380, h: 246 },
  tablet: { w: 190, h: 262 },
  phone: { w: 84, h: 172 },
};

export interface Placed {
  /** Px from the start of the line, to its middle. */
  x: number;
  w: number;
  h: number;
  /** The room its name has. */
  slot: number;
}

/**
 * Places forms on a line of `width` px, in their real proportions and as large as they fit: the tallest at most `high`
 * px. A small thing still has the room of its name, `name` px; `gap` px between two. `near`: what is further away is
 * drawn so much smaller.
 */
export function onLine(forms: readonly Form[], width: number, high: number, name: number, gap: number, near: readonly number[] = []): Placed[] {
  if (!forms.length) return [];
  const of = (i: number) => near[i] ?? 1;
  const total = (s: number) => forms.reduce((sum, f, i) => sum + Math.max(name, SIZE[f].w * s * of(i)), 0) + gap * (forms.length - 1);
  let [lo, hi] = [0, high / Math.max(...forms.map((f, i) => SIZE[f].h * of(i)))];
  if (total(hi) > width) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (total(mid) > width) hi = mid;
      else lo = mid;
    }
    hi = lo;
  }
  const s = hi;
  // where not even the names fit, they share what there is
  const squeeze = Math.min(1, width / total(s));
  let x = (width - total(s) * squeeze) / 2;
  return forms.map((f, i) => {
    const slot = Math.max(name, SIZE[f].w * s * of(i)) * squeeze;
    const at = x + slot / 2;
    x += slot + gap * squeeze;
    return { x: at, w: SIZE[f].w * s * of(i), h: SIZE[f].h * s * of(i), slot };
  });
}
