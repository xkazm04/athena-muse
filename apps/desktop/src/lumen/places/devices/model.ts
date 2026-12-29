// What Devices shows (ADR 0197): every device as one thing with a form, a name and how it is,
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

/** What this page says of a view. Of a computer's reading, new every few seconds, that is its room, and whether it has a
 *  battery (`formOf`); the figures are in Settings. How a link is known (`evidence`: when it last said hello) is told by
 *  nobody: what follows from it is the link's state. */
const saidOf = (view: DevicesView): string =>
  JSON.stringify(view, (key, value: unknown) => {
    if (key === "evidence") return undefined;
    if (key !== "vitals" || !value) return value;
    const { room, slots, battery_pct } = value as Vitals;
    return { room, slots, battery: typeof battery_pct === "number" };
  });

/** Picks the view out of the store, and stays with the one it has for as long as this page would say the same of both. */
export function stays(): (state: { view: DevicesView | null }) => DevicesView | null {
  let [last, said]: [DevicesView | null, string | null] = [null, null];
  return ({ view }) => {
    if (view === last) return last;
    const now = view && saidOf(view);
    if (now === null || now !== said) [last, said] = [view, now];
    return last;
  };
}

/** What waits for the person's answer or act. */
export const waitsForYou = (d: Device): boolean => d.standing === "asking" || d.standing === "needs";
/** Her light is in it. */
export const isLit = (d: Device): boolean => d.standing === "self" || d.standing === "here";

/** What it may do with her here, in the order it is told: each thing there is, and whether it may. Null: this computer. */
export function mayOf(d: Device): { grant: Grant; may: boolean }[] | null {
  if (!d.peer) return null;
  // apps and memory are between computers
  const all: Grant[] = d.kind === "pc" ? ["chat", "approve", "memory", "apps", "work"] : ["chat", "approve"];
  return all.map((grant) => ({ grant, may: d.peer!.grants.includes(grant) }));
}

/** Its room for work. `quiet`: it was measured once and is not heard now; a phone has none, since no work runs on it. */
export type RoomSaid = Room | "quiet" | "unknown" | null;
export function roomOf(d: Device): RoomSaid {
  if (d.kind === "phone") return null;
  if (d.vitals?.room) return d.vitals.room;
  return d.standing === "asleep" || d.standing === "away" ? "quiet" : "unknown";
}

/** Not here, and not heard from for this long: it stands with the others that are away. */
const LONG_MS = 24 * 60 * 60_000;
export const isLongAway = (d: Device, now: number): boolean => !waitsForYou(d) && !isLit(d) && now - timeOf(d.seen) >= LONG_MS;

/** Millimetres, about: the width and height each form is drawn to, with what it stands on. */
export const SIZE: Readonly<Record<Form, { w: number; h: number }>> = {
  desk: { w: 540, h: 430 },
  laptop: { w: 380, h: 246 },
  tablet: { w: 190, h: 262 },
  phone: { w: 84, h: 172 },
};
/** A small thing stands a little nearer than a large one, so that it is seen beside it. */
const NEARER: Readonly<Record<Form, number>> = { desk: 1, laptop: 1.16, tablet: 1.2, phone: 1.36 };
const wide = (f: Form) => SIZE[f].w * NEARER[f];
const tall = (f: Form) => SIZE[f].h * NEARER[f];

export interface Placed {
  /** Px from the left of the window to its middle. */
  x: number;
  w: number;
  h: number;
  /** The room it has on the line. */
  slot: number;
}
/** Things that stand together. Their words have the room from `x` on, `w` px. */
export interface Group {
  at: Placed[];
  x: number;
  w: number;
}

/** Forms side by side between two places, as large as they fit: a computer at most `high` px. `asked`: the room each has
 *  at least; `back`: what is further away is drawn so much smaller. */
export function sideBySide(forms: readonly Form[], [from, to]: readonly [number, number], high: number, asked: number | readonly number[], apart: number, back: readonly number[] = []): Placed[] {
  if (!forms.length) return [];
  const room = Math.max(1, to - from);
  // where not even the least fits, they share what there is, and still have their shapes
  const ask = forms.map((_, i) => (typeof asked === "number" ? asked : (asked[i] ?? 0)));
  const fits = room / (ask.reduce((sum, a) => sum + a, 0) + apart * forms.length);
  const least = ask.map((a) => (fits < 1 ? a * fits * 0.8 : a));
  const gap = fits < 1 ? apart * fits : apart;
  const of = (i: number) => back[i] ?? 1;
  const total = (s: number) => forms.reduce((sum, f, i) => sum + Math.max(least[i]!, wide(f) * s * of(i)), 0) + gap * (forms.length - 1);
  let s = high / Math.max(SIZE.desk.h, ...forms.map((f, i) => tall(f) * of(i)));
  if (total(s) > room) {
    let [lo, hi] = [0, s];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (total(mid) > room) hi = mid;
      else lo = mid;
    }
    s = lo;
  }
  let x = from + (room - total(s)) / 2;
  return forms.map((f, i) => {
    const slot = Math.max(least[i]!, wide(f) * s * of(i));
    const at = x + slot / 2;
    x += slot + gap;
    return { x: at, w: wide(f) * s * of(i), h: tall(f) * s * of(i), slot };
  });
}

/** A computer that is away for long is at most so high, and less where those here need the room; one that can be added
 *  stands nearer. */
const SMALL = 84;
const SMALLER = 54;
const ADD = 108;
/** Px a finger needs, between two that are away, and between those here, the ones away and the ones to add. */
const HAND = 44;
const CLOSE = 8;
const APART = 34;
const GAP = 6;
const STEPS = 12;

export interface Line {
  near: Placed[];
  /** Each of those here has the room of its name; else they have one place for words together. */
  named: boolean;
  far: Group;
  adds: Group;
}

export interface Asked {
  /** `name`: the room its name has at least. */
  near: readonly { form: Form; back: number; name: number }[];
  far: readonly Form[];
  adds: readonly Form[];
  w: number;
  edge: number;
  /** Px from the left to where her face ends. */
  face: number;
  /** A computer is at most so high beside her; nothing under her is higher than her chin. */
  high: number;
  under: number;
  /** The room of the words under the ones that are away, and under the ones to add. */
  name: number;
  said: number;
  mirror: boolean;
}

const endOf = (at: readonly Placed[]) => (at.length ? at.at(-1)!.x + at.at(-1)!.slot / 2 : 0);

/**
 * Where all of them stand. She is at the left whichever way the page is read, so what is small stands under her: the ones
 * that are away, and, when the page is read from the right, the ones that can be added. Those here now have the rest of
 * the line, and none that comes before her is higher than her chin.
 */
export function standAll(asked: Asked): Line {
  const line = standWith(asked, SMALL);
  return line.named || !asked.far.length ? line : standWith(asked, SMALLER);
}

function standWith({ near, far, adds, w, edge, face, high, under, name, said, mirror }: Asked, small: number): Line {
  // small things together, in the middle of the room their words need, the first of them where reading begins
  const together = (forms: readonly Form[], from: number, most: number, high: number, words: number): Group => {
    const at = sideBySide(forms, [0, most], high, HAND, CLOSE);
    const [start, end] = [at.length ? at[0]!.x - at[0]!.slot / 2 : 0, endOf(at)];
    const room = forms.length ? Math.max(end - start, words) : 0;
    const shift = from - start + (room - end + start) / 2;
    return { at: at.map((a) => ({ ...a, x: mirror ? 2 * from + room - a.x - shift : a.x + shift })), x: from, w: room };
  };
  const less = Math.max(HAND, under);
  const added = together(adds, 0, Math.max(200, said), mirror ? Math.min(ADD, less * 1.4) : ADD, said);
  const moved = mirror ? edge : w - edge - added.w;
  const toAdd: Group = { at: added.at.map((a) => ({ ...a, x: a.x + moved })), x: moved, w: added.w };

  const begin = mirror ? edge + toAdd.w + APART : edge;
  const away = together(far, begin, Math.max(w * 0.2, face - begin), Math.min(small, less), name);
  const first = begin + (away.w ? away.w + APART : 0);
  const last = mirror ? w - edge : toAdd.x - APART;

  const forms = near.map((n) => n.form);
  const names = near.map((n) => Math.max(HAND, n.name));
  const all = names.reduce((sum, n) => sum + n + GAP, 0);
  const put = (from: number, high: number, named: boolean): Placed[] => {
    const at = sideBySide(forms, [from, last], high, named ? names : HAND, GAP, near.map((n) => n.back));
    return mirror ? at.map((a) => ({ ...a, x: from + last - a.x })) : at;
  };
  // as far under her as the ones standing there stay below her chin: the further, the more room for all
  const fits = (from: number) => all <= last - from;
  const beside = Math.max(first, face);
  const best = (named: boolean): Placed[] | null => {
    let best: Placed[] | null = null;
    for (let i = 0; i <= STEPS; i++) {
      const from = beside + ((first - beside) * i) / STEPS;
      if (named && !fits(from)) continue;
      for (const top of [high, Math.min(high, less)]) {
        const at = put(from, top, named);
        const clear = at.every((p) => p.x - p.w / 2 >= face || p.h <= less + 0.5);
        if (clear && (at[0]?.h ?? 0) > (best?.[0]?.h ?? 0)) best = at;
      }
    }
    return best;
  };
  const named = best(true);
  return { near: named ?? best(false) ?? put(first, Math.min(high, less), false), named: !!named || !near.length, far: away, adds: toAdd };
}
