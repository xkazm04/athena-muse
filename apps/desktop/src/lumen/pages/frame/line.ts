// The private line between the window and a page of hers (docs/features/pages.md, "What holds a page"). The page is read
// as a stranger's: each message is taken apart here and only what has the right shape goes on, and what is written counts
// once for a real press, which the browser itself vouches for in this window.

import type { PageRecord, PageRow } from "../../../lib/contract";

/** A careful field an act would change or empty, with what it held. */
export interface Asked {
  of: string;
  title: string;
  field: string;
  held: unknown;
}

export interface DayOut {
  title: string;
  day: string;
  time?: string;
  minutes?: number;
}

export type Leaving =
  | { as: "text"; name: string; body: string; list?: string }
  /** `sheet`: the paper as the page drew it. A stranger's HTML: it is never put into a window of ours. */
  | { as: "print"; name: string; body: string; sheet?: string; style?: string; list?: string }
  | { as: "calendar"; name: string; days: DayOut[]; list?: string }
  | { as: "table"; name: string; head: string[]; rows: (string | number)[][]; list?: string };

/** What a page may say. `id`: what an answer names. */
export type Heard =
  /** `somebody`: a key, a press or a scroll of the person in there, once a minute at most and nothing about it. */
  | { type: "alive" | "somebody"; id: number }
  /** `empty`: it stands, and nothing is to be seen on it (said by the page of a folder's project, frontpage/bridge.js). */
  | { type: "ready"; id: number; empty?: true }
  /** The page of a folder's project would have the window open a run, a goal or the work view (ADR 0240). */
  | { type: "shows"; id: number; press: number; kind: "run" | "goal" | "work"; of: string }
  | { type: "error"; id: number; words: string }
  | { type: "unpressed"; id: number; of: string }
  | { type: "press"; id: number; n: number }
  | { type: "stray"; id: number; key: string }
  | { type: "hand"; id: number }
  | { type: "undo"; id: number; press: number }
  | { type: "act"; id: number; press: number; says?: string; put: PageRow[]; keep: PageRow[]; remove: string[]; asks: Asked[] }
  | { type: "ask"; id: number; press: number; words: string; about: string[] }
  | { type: "propose"; id: number; press: number; what: string; to: string; words: string; checks: string[]; done?: [string, string, Record<string, unknown>] }
  | { type: "out"; id: number; press: number; leaving: Leaving }
  | { type: "past"; id: number; press: number; of: string; title: string; x: number; y: number; last?: { field: string; day: string } }
  /** Where the page stands: "home", "view:key" or "take:paper". */
  | { type: "view"; id: number; at: string; places?: true }
  /** The answer to `quiet`: somebody is at the page, or something on it is not kept yet. `held`: it would be so on its first view too. */
  | { type: "quiet"; id: number; busy: boolean; held: boolean }
  /** What was laid in last: whether it is in this view, whether it can be seen there, and one record of it. `at`: a place for
   *  the answer beside it, in the page's px, and nothing of what stands there. */
  | { type: "lit"; id: number; here: boolean; seen: boolean; of: string; at?: Rect }
  /** The answer to `there`: of each record the window named whether it can be seen, and whether no words stand in that place. */
  | { type: "there"; id: number; seen: boolean[]; clear: boolean }
  | { type: "tried"; id: number; said: Record<string, unknown> };

export type What = "waiting" | "kept" | "copied" | "sent" | "not_sent";

export interface Place {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What goes in. */
export type Told =
  | { type: "answer"; id: number; what: What; rows?: PageRecord[]; removed?: string[]; failed?: true }
  | { type: "records"; rows: PageRecord[]; removed?: string[]; all?: true }
  | { type: "carried"; rows: PageRecord[]; removed: string[] }
  | { type: "says"; words: unknown[] }
  | { type: "look"; look: "dark" | "light"; dress: Record<string, string> }
  | { type: "day"; day: string }
  | { type: "open"; to: string }
  | { type: "back" }
  | { type: "quiet" }
  /** Bring what was laid in last into the first `until` px, where nothing of the window lies over it. */
  | { type: "sight"; until: number; answer?: readonly [wide: number, high: number] }
  /** Which of these records can be seen without scrolling, and whether the place `at`, in the page's px, has no words of it. */
  | { type: "there"; of: string[]; at: Place }
  | { type: "yours"; yours: boolean }
  | ({ type: "try"; what: string } & Record<string, unknown>);

/** How long a press stays good for its act: a field is left long after its last letter. */
export const PRESS_MS = 60_000;
/** The browser tells this window of a press in the frame a moment after the frame. */
const VOUCH_MS = 250;
/** The most a page may say at once: a table to take away. */
const SAID_MAX = 1_500_000;
/** More than this in a second is no page at work: it is closed. A page that is used says a dozen things a second at most. */
export const MANY = 400;
/** So many messages past the open line, ever: a page has no use for one, and one may be of any size. */
export const PAST_LINE = 3;
const ROWS_MAX = 5000;
const REF = /^[a-z][a-z0-9_]{0,60}:[^\p{Cc}]{1,200}$/u;
const DAY = /^\d{4}-\d\d-\d\d$/;

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw => typeof x === "object" && x !== null && !Array.isArray(x);
const words = (x: unknown, max = 200_000): string => (typeof x === "string" ? x.slice(0, max) : "");
const list = (x: unknown, max = ROWS_MAX): unknown[] => (Array.isArray(x) ? x.slice(0, max) : []);
const refs = (x: unknown): string[] => list(x).filter((r): r is string => typeof r === "string" && REF.test(r));

const rows = (x: unknown): PageRow[] =>
  list(x).flatMap((r): PageRow[] => {
    if (!isRaw(r) || !REF.test(`${String(r.kind)}:${String(r.key)}`)) return [];
    return [{
      kind: String(r.kind), key: String(r.key),
      ...(isRaw(r.fields) ? { fields: r.fields } : {}),
      ...(Array.isArray(r.empty) ? { empty: r.empty.filter((f): f is string => typeof f === "string") } : {}),
      ...(isRaw(r.was) ? { was: r.was } : {}),
    }];
  });

function leaving(m: Raw): Leaving | null {
  const name = words(m.name, 200).trim(), more = typeof m.list === "string" ? { list: m.list.slice(0, 80) } : {};
  if (m.as === "text") return { as: "text", name, body: words(m.body), ...more };
  if (m.as === "print") return { as: "print", name, body: words(m.body), ...(typeof m.sheet === "string" && m.sheet ? { sheet: m.sheet } : {}), ...(typeof m.style === "string" && m.style ? { style: m.style } : {}), ...more };
  if (m.as === "calendar")
    return {
      as: "calendar", name, ...more,
      days: list(m.days).flatMap((d): DayOut[] => {
        if (!isRaw(d) || !DAY.test(String(d.day)) || Number.isNaN(Date.parse(String(d.day)))) return [];
        const minutes = Number(d.minutes);
        return [{ title: words(d.title, 500), day: String(d.day), ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.time)) ? { time: String(d.time) } : {}), ...(minutes > 0 && minutes < 10_000 ? { minutes: Math.round(minutes) } : {}) }];
      }),
    };
  if (m.as === "table") {
    const cell = (c: unknown) => (typeof c === "number" && Number.isFinite(c) ? c : words(c, 5000));
    return { as: "table", name, ...more, head: list(m.head, 200).map((c) => String(cell(c))), rows: list(m.rows).map((l) => list(l, 200).map(cell)) };
  }
  return null;
}

export type Rect = readonly [x: number, y: number, wide: number, high: number];
const rect = (at: unknown): { at?: Rect } => (Array.isArray(at) && at.length === 4 && at.every((n) => typeof n === "number" && Math.abs(n) < 1e5) && at[2] > 0 && at[3] > 0 ? { at: at.map(Math.round) as unknown as Rect } : {});

/** One message as what it is, or null for anything else. */
export function read(m: unknown): Heard | null {
  if (!isRaw(m) || typeof m.id !== "number" || !Number.isSafeInteger(m.id)) return null;
  const id = m.id, press = typeof m.press === "number" ? m.press : -1;
  switch (m.type) {
    case "alive":
    case "somebody":
      return { type: m.type, id };
    case "ready":
      return { type: "ready", id, ...(m.empty === true ? { empty: true as const } : {}) };
    case "shows":
      return m.kind === "work" || ((m.kind === "run" || m.kind === "goal") && typeof m.of === "string" && /^[\w-]{1,80}$/.test(m.of)) ? { type: "shows", id, press, kind: m.kind, of: m.kind === "work" ? "" : String(m.of) } : null;
    case "error":
      return { type: "error", id, words: words(m.words, 300) };
    case "unpressed":
      return { type: "unpressed", id, of: words(m.of, 260) };
    case "press":
      return typeof m.n === "number" && Number.isSafeInteger(m.n) ? { type: "press", id, n: m.n } : null;
    case "hand":
      return { type: "hand", id };
    case "stray":
      return typeof m.key === "string" && ([...m.key].length === 1 || m.key === "Backspace" || m.key === "Enter") ? { type: "stray", id, key: m.key } : null;
    case "undo":
      return { type: "undo", id, press };
    case "act": {
      const asks = list(m.asks, 200).flatMap((a): Asked[] => (isRaw(a) && REF.test(String(a.of)) && typeof a.field === "string" ? [{ of: String(a.of), title: words(a.title, 200), field: a.field, held: a.held }] : []));
      const act = { type: "act" as const, id, press, ...(m.says ? { says: words(m.says, 200) } : {}), put: rows(m.put), keep: rows(m.keep), remove: refs(m.remove), asks };
      return act.put.length + act.keep.length + act.remove.length ? act : null;
    }
    case "ask":
      return { type: "ask", id, press, words: words(m.words, 4000), about: list(m.about, 40).map((a) => words(a, 260)) };
    case "propose": {
      const done = Array.isArray(m.done) && isRaw(m.done[2]) && REF.test(`${String(m.done[0])}:${String(m.done[1])}`) ? ([String(m.done[0]), String(m.done[1]), m.done[2]] as [string, string, Raw]) : undefined;
      return { type: "propose", id, press, what: words(m.what, 300), to: words(m.to, 300), words: words(m.words, 20_000), checks: list(m.checks, 12).map((c) => words(c, 400)).filter(Boolean), ...(done ? { done } : {}) };
    }
    case "out": {
      const out = leaving(m);
      return out && { type: "out", id, press, leaving: out };
    }
    case "view":
      return typeof m.at === "string" && m.at ? { type: "view", id, at: m.at.slice(0, 260), ...(m.places === true ? { places: true as const } : {}) } : null;
    case "past": {
      const x = Number(m.x), y = Number(m.y);
      if (!REF.test(String(m.of)) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      const l = isRaw(m.last) && DAY.test(String(m.last.day)) ? { last: { field: String(m.last.field), day: String(m.last.day) } } : {};
      return { type: "past", id, press, of: String(m.of), title: words(m.title, 200), x, y, ...l };
    }
    case "quiet":
      return { type: "quiet", id, busy: m.busy !== false, held: m.held !== false };
    case "lit":
      return { type: "lit", id, here: m.here === true, seen: m.seen === true, of: REF.test(String(m.of)) ? String(m.of) : "", ...rect(m.at) };
    case "there":
      return { type: "there", id, seen: list(m.seen, 200).map((s) => s === true), clear: m.clear === true };
    case "tried":
      return { type: "tried", id, said: m };
    default:
      return null;
  }
}

/** Which presses were real: the browser says so in this window, and each is good once for an act and once for a wish. */
export class Presses {
  private good = new Map<number, { at: number; vouched: Promise<boolean>; act: boolean; wish: boolean }>();
  private highest = 0;
  constructor(
    private readonly active: () => boolean = () => navigator.userActivation?.isActive ?? false,
    private readonly now: () => number = () => performance.now(),
  ) {}

  heard(n: number): void {
    if (n <= this.highest) return; // a number counts once
    this.highest = n;
    this.good.set(n, { at: this.now(), vouched: this.vouch(), act: true, wish: true });
    if (this.good.size > 40) this.good.delete(this.good.keys().next().value!);
  }

  private async vouch(): Promise<boolean> {
    for (const until = this.now() + VOUCH_MS; ; ) {
      if (this.active()) return true;
      if (this.now() >= until) return false;
      await new Promise((done) => setTimeout(done, 20));
    }
  }

  /** That it was real, without using it up: for what only shows something. */
  async was(n: number): Promise<boolean> {
    const press = this.good.get(n);
    return !!press && this.now() - press.at <= PRESS_MS && press.vouched;
  }

  async take(n: number, what: "act" | "wish"): Promise<boolean> {
    const press = this.good.get(n);
    if (!press?.[what] || this.now() - press.at > PRESS_MS) return false;
    press[what] = false;
    return press.vouched;
  }
}

export interface Line {
  send: (told: Told) => void;
  end: () => void;
}

/** Opens the line of the page in `frame`: the first door it opens, and no second one. */
export function lineTo(frame: HTMLIFrameElement, hear: (heard: Heard) => void, onDoor: () => void = () => {}, onFlood: () => void = () => {}): Line {
  let port: MessagePort | null = null, from = 0, many = 0, past = 0;
  const end = () => {
    window.removeEventListener("message", door);
    if (port) {
      port.onmessage = null;
      port.close();
    }
  };
  /** Whether one more is too many; then the line is shut, and nothing that still comes is looked at. */
  const floods = (aside = false) => {
    const now = performance.now();
    if (now - from > 1000) [from, many] = [now, 0];
    if (aside) past++;
    if (++many <= MANY && past <= PAST_LINE) return false;
    end();
    onFlood();
    return true;
  };
  const door = (e: MessageEvent) => {
    if (e.source === null || e.source !== frame.contentWindow) return;
    // once the line is open a page has nothing to say here: it is counted, and its words are not even unpacked
    if (floods(!!port) || port || e.origin !== "null") return;
    const [first] = e.ports;
    if (!isRaw(e.data) || e.data.athena !== 1 || e.data.type !== "door" || e.data.bridge !== 1 || !first) return;
    port = first;
    port.onmessage = (m) => {
      if (floods()) return;
      const said: unknown = m.data;
      if (typeof said !== "string" || said.length > SAID_MAX) return; // its length first: nothing is read that is too long
      let what: unknown = null;
      try {
        what = JSON.parse(said);
      } catch {
        return; // not something the bridge says
      }
      const heard = read(what);
      if (heard) hear(heard);
    };
    onDoor();
  };
  window.addEventListener("message", door);
  return {
    send: (told) => port?.postMessage(told),
    end,
  };
}
