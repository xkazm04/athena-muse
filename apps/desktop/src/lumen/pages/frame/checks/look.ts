// What can be seen to be wrong with it, on its own records and on changed ones, in every size and
// light it will stand in. Whether it may be shown is `opens`; the rest is looked at
// behind the page, never longer than LOOK_S: what was not reached says so.

import type { PageFinding, PageShowBody } from "../../../../lib/contract";
import { openRoom, roomOf, type Eye, type Room, type Size } from "./room";

/** A check that got no answer did not look. It must never pass for that: a slow computer would let a faulty page through. */
export const LATE = "The page answered too late to tell";

export const LOOK_S = 40;
/** So many pages stand at once: more of them only wait for each other. */
const AT_ONCE = 3;

/** What one look finds, by the names of checks.js. */
export interface Seen {
  small: string[]; marks: string[]; cut: string[]; broken: string[]; lying: string[]; pale: string[]; unsure: string[]; bad: string[]; raw: string[]; nameless: string[];
  keys: string[]; veiled: string[]; bare: string[]; beside: string[]; turned: string[]; names: string[];
  lists: string[]; figures: string[]; unmarked: string[]; keptFrom: string[]; typedIn: string[]; minus: string[]; markup: string[]; wide: number; many: number; failed?: string;
}
/** Each check: its name in `PageFinding`, and what she is told when it fails, to mend by. */
export const LOOKS = {
  errors: "The page threw an error",
  hangs: "The page did not come up, or stopped answering",
  unpressed: "The page writes or sends by itself, without a press",
  small: "Words under 15 px, or marks under 13",
  cut: "Words are cut off",
  broken: "A word is broken in the middle",
  lying: "Words lie on each other, or run into each other",
  pale: "Words are too pale against what is behind them (4.5:1 at least, 3:1 for large ones)",
  nameless: "A control has no name",
  keys: "Something acts on a press and the keyboard cannot reach or press it",
  veiled: "Something that cannot be seen lies over a control and takes the press",
  wide: "The page is wider than the window",
  below: "On the overview, seen only after scrolling",
  raw: "A day stands there as a machine writes it",
  bad: "A word a program left behind stands on the page",
  lists: "A signed list differs from its rule",
  figures: "A signed figure differs from its rule",
  bare: "A number stands alone and is no signed figure and nothing of the records",
  beside: "The row of a record says the day before or after its own",
  turned: "Words that are read from the right are laid from the left",
  answered: "A question that is answered stays among the open ones",
  unmarked: "Something Athena drafted stands there without its mark",
  typed_in: "The name of a record is typed into the code",
  kept_from: "Somebody who must not know is among those to be asked",
  markup: "Words out of a record are taken for code",
  minus: "A number of days is below zero",
} as const;
export type LookName = keyof typeof LOOKS;

/** What was found, under its check, each thing once, with where it was seen first. */
export class Findings<N extends string> {
  private readonly lines = new Map<N, string[]>();
  private readonly tried = new Set<N>();
  private readonly unfinished = new Map<N, string>();
  private readonly beside = new Map<N, string[]>();
  constructor(private readonly says: Record<N, string>) {}
  add(name: N, where: string, found: readonly string[]): void {
    this.tried.add(name);
    const l = this.lines.get(name) ?? [];
    this.lines.set(name, l);
    for (const f of found) if (!l.some((x) => x === f || x.startsWith(`${f} [`))) l.push(where ? `${f} [${where}]` : f);
  }
  /** Tried in part: silent so far, which is not the same as all right. */
  partly(name: N, line: string): void {
    this.unfinished.set(name, line);
  }
  /** What a check cannot tell of a thing: no fault, and it never passes for looked at. */
  unsure(name: N, where: string, of: readonly string[]): void {
    const l = this.beside.get(name) ?? [];
    this.beside.set(name, l);
    for (const f of of) if (!l.some((x) => x === f || x.startsWith(`${f} [`))) l.push(where ? `${f} [${where}]` : f);
  }
  /** This check has found something. */
  fault(name?: string): boolean {
    return !!this.lines.get(name as N)?.length;
  }
  all(): PageFinding[] {
    return (Object.keys(this.says) as N[]).map((check) => {
      const l = this.lines.get(check) ?? [];
      if (l.length) return { check, ok: "no", line: `${this.says[check]}: ${l.slice(0, 8).join(" | ")}${l.length > 8 ? ` | and ${l.length - 8} more` : ""}` };
      const rest = this.unfinished.get(check);
      if (rest) return { check, ok: "not_tried", line: rest };
      const open = this.beside.get(check);
      if (this.tried.has(check) && open?.length) return { check, ok: "yes", line: `Not measured, a picture or a run of colours is behind them: ${open.slice(0, 8).join(" | ")}${open.length > 8 ? ` | and ${open.length - 8} more` : ""}` };
      return this.tried.has(check) ? { check, ok: "yes" } : { check, ok: "not_tried" };
    });
  }
}

const SEEN: [LookName, keyof Seen][] = [["small", "small"], ["small", "marks"], ["cut", "cut"], ["broken", "broken"], ["lying", "lying"], ["pale", "pale"], ["nameless", "nameless"], ["keys", "keys"], ["veiled", "veiled"], ["bare", "bare"], ["beside", "beside"], ["turned", "turned"], ["bad", "bad"], ["raw", "raw"], ["lists", "lists"], ["figures", "figures"], ["unmarked", "unmarked"], ["kept_from", "keptFrom"], ["typed_in", "typedIn"], ["minus", "minus"], ["markup", "markup"]];

/** Puts one look under its checks. `but`: what does not count here. */
export function put(found: Findings<LookName>, where: string, seen: Seen | null, room: Room, but: readonly LookName[] = []): void {
  if (!seen || seen.failed) {
    heard(found, where, room);
    if (!seen && !room.lives()) return found.add("hangs", where, ["no answer"]);
    const why = seen?.failed ? `The look broke off: ${seen.failed}` : LATE;
    for (const name of ["hangs", "wide", ...SEEN.map(([n]) => n)] as const) if (!but.includes(name)) found.partly(name, why);
    return;
  }
  found.add("hangs", where, []);
  for (const [name, key] of SEEN) if (!but.includes(name)) found.add(name, where, seen[key] as string[]);
  if (!but.includes("pale")) found.unsure("pale", where, seen.unsure);
  if (!but.includes("wide")) found.add("wide", where, seen.wide > 1 ? [`by ${seen.wide} px`] : []);
  heard(found, where, room);
}
export function heard(found: Findings<LookName>, where: string, room: Room): void {
  found.add("errors", where, room.heard.flatMap((m) => (m.type === "error" ? [m.words] : [])));
  found.add("unpressed", where, room.heard.flatMap((m) => (m.type === "unpressed" ? [m.of] : m.type === "act" ? ["a record"] : [])));
}

interface Fits { below: string[]; goes: string[]; stands: string[]; room: string }
/** What `fits` learned at each size: no fault by itself. A wish is measured against it (`wish.py`). */
interface Rooms { room: string[]; goes: string[]; stands: string[] }
/** The overview at one size: what of it nobody sees without scrolling, and what stands where, for whoever puts something there later. */
async function fits(found: Findings<LookName>, room: Room, where: string, rooms: Rooms): Promise<void> {
  const seen = await room.ask<Fits & { failed?: string }>("fits");
  if (!seen || seen.failed) return found.partly("below", LATE);
  found.add("below", where, seen.below);
  rooms.room.push(`${where} ${seen.room}`);
  for (const k of ["goes", "stands"] as const) rooms[k].push(...seen[k].map((name) => `${name} [${where}]`));
}

/** Whether a page can be shown at all: it comes up, throws nothing, writes nothing by itself, every place on it opens, and
 *  what was signed is right. */
export const OPENS_S = 15;
const FIRST = ["errors", "hangs", "unpressed", "lists", "figures", "kept_from"] as const;

export async function opens(eye: Eye, seconds = OPENS_S): Promise<{ found: PageFinding[]; seconds: number }> {
  const found = new Findings<LookName>(LOOKS), from = performance.now();
  const over = () => performance.now() - from > seconds * 1000 || !!eye.signal?.aborted;
  const all = (Object.keys(LOOKS) as LookName[]).filter((n) => !(FIRST as readonly string[]).includes(n));
  const room = await openRoom(eye, { trial: "today" }, DESK);
  let late: string[] = [];
  if (room === "hangs") found.add("hangs", "", ["it did not come up"]);
  else if (room === "late") late = ["the page itself"];
  else {
    try {
      put(found, "", await room.ask<Seen>("look", { first: true }), room, all);
      if (!found.fault("hangs")) late = (await everyView(found, room, over, all, Infinity)).late;
    } finally {
      room.end();
    }
  }
  const gate = found.all().filter((f) => (FIRST as readonly string[]).includes(f.check));
  // a page that broke has nothing more to tell; one there was no time for says nothing of itself
  if (!gate.some((f) => f.ok === "no")) gate.push(late.length ? { check: "places", ok: "not_tried", line: `Not opened: ${late.join(" | ")}` } : { check: "places", ok: "yes" });
  return { found: gate, seconds: Math.round((performance.now() - from) / 100) / 10 };
}

/** So many views are looked at one after the other, and no deeper than this. Whether a page may be shown rests on all of
 *  them: a limit of ours is no fault of the page and none of the computer. */
const VIEWS_MAX = 20, DEEP = 3;
interface Doors { views: string[]; papers: string[]; at: string; ids: string[] }
const nameOf = (id: string) => (id.startsWith("take:") ? id : id.split(":")[0]!);

/** What stands in each view, by its id: figures and records. */
type Shown = Record<string, string[]>;
async function stood(room: Room, at: string, shown: Shown): Promise<void> {
  const seen = await room.ask<{ shown?: string[] }>("shown");
  if (seen?.shown) shown[at] = seen.shown;
}

/** Opens each view once, from what stands there, and each paper. What no press leads to today is named, not guessed. */
async function everyView(found: Findings<LookName>, room: Room, over: () => boolean, but: readonly LookName[] = [], most = VIEWS_MAX, shown?: Shown, light = ""): Promise<{ late: string[]; never: string[] }> {
  const home = await room.ask<Doors>("doors");
  if (!home) return { late: ["the views below the first"], never: [] };
  if (!home.views.length) return { late: [], never: [] };
  const known = new Set(["home"]), ways: string[][] = [], late: string[] = [];
  const add = (ids: readonly string[], path: string[]) => {
    for (const id of ids) if (path.length < DEEP && !known.has(nameOf(id))) {
      known.add(nameOf(id));
      ways.push([...path, id]);
    }
  };
  add(home.ids, []);
  for (let n = 0; ways.length && n < most && !over(); n++) {
    const path = ways.shift()!, id = path.at(-1)!;
    const went = await room.ask<{ at: string }>("go", { path });
    if (!went) late.push(id);
    else if (went.at === id) {
      put(found, light ? `${id}, ${light}` : id, await room.ask<Seen>("look", {}), room, but);
      if (shown) await stood(room, id, shown);
      const doors = await room.ask<Doors>("doors");
      if (!doors) late.push(`what "${id}" opens`);
      add(doors?.ids ?? [], path);
    } else heard(found, id, room);
  }
  const never = [...home.views, ...home.papers.map((p) => `take:${p}`)].filter((name) => !known.has(name));
  return { late: [...late, ...ways.map((w) => w.at(-1)!)], never };
}

const DESK = roomOf(1440, 900), SMALL = roomOf(1280, 720), WIDE = roomOf(1920, 1080), LARGE = roomOf(1280, 720, 16 / 14);

export async function look(eye: Eye, seconds = LOOK_S): Promise<{ found: PageFinding[]; seconds: number }> {
  const found = new Findings<LookName>(LOOKS), missed: string[] = [], unled: string[] = [], rooms: Rooms = { room: [], goes: [], stands: [] }, shown: Shown = {};
  const from = performance.now(), over = () => performance.now() - from > seconds * 1000 || !!eye.signal?.aborted || found.fault(eye.until);
  const see = (room: Room, first = false) => room.ask<Seen>("look", { first });
  const other: Partial<PageShowBody> = { look: eye.show.look === "dark" ? "light" : "dark", dress: {} };
  const by = `by ${other.look === "light" ? "day" : "night"}`;
  const one = async (where: string, body: Partial<PageShowBody>, more?: (room: Room, seen: Seen | null) => Promise<void>, size: Size = DESK, but: readonly LookName[] = []) => {
    if (over()) return void missed.push(where);
    const room = await openRoom(eye, body, size);
    if (room === "hangs") return found.add("hangs", where, ["it did not come up"]);
    if (room === "late") return void missed.push(where || "the page itself");
    try {
      const seen = await see(room, !where);
      put(found, where, seen, room, but);
      if (more) await more(room, seen);
    } finally {
      room.end();
    }
  };
  let named: (names: string[] | null) => void = () => {};
  const names = new Promise<string[] | null>((done) => (named = done));
  /** What is told is told in a room of its own: it writes there. */
  const told = async () => {
    if (over()) return void missed.push("the answers");
    const room = await openRoom(eye, { trial: "today" }, DESK);
    if (typeof room === "string") return found.partly("answered", LATE);
    try {
      const doors = (await room.ask<Doors>("doors"))?.ids ?? [], known = new Set<string>();
      for (const id of ["", ...doors]) {
        if (known.has(nameOf(id)) || known.size > 8 || id.startsWith("take:")) continue;
        known.add(nameOf(id));
        if (over()) return found.partly("answered", LATE);
        if (id && (await room.ask<{ at: string }>("go", { path: [id] }))?.at !== id) continue;
        const seen = await room.ask<{ left?: string[] }>("answered", {}, 15000);
        if (!seen?.left) return found.partly("answered", LATE);
        found.add("answered", id, seen.left);
      }
    } finally {
      room.end();
    }
  };
  const work: (() => Promise<void>)[] = [
    () => one("", { trial: "today" }, async (room, seen) => {
      named(seen?.names ?? null);
      await fits(found, room, "1440 x 900", rooms);
      await stood(room, "home", shown);
      for (const [where, size] of [["1280 x 720", SMALL], ["1920 x 1080", WIDE], ["large letters", LARGE]] as const) {
        if (over()) return void missed.push(where);
        room.size(size);
        put(found, where, await see(room), room);
        if (size === SMALL) await fits(found, room, where, rooms);
      }
      // a page in one language turned round: what falls apart is laid out by left and right. What was put on a line of time by its
      // distance from one side lies on something else then, and no page is ever shown so
      room.size(DESK);
      await room.ask("turn", { dir: document.documentElement.dir === "rtl" ? "ltr" : "rtl" });
      put(found, "right to left", await see(room), room, ["small", "lying", "pale", "nameless", "keys", "veiled", "bare", "beside", "turned", "bad", "lists", "figures", "unmarked", "kept_from", "typed_in", "minus", "raw"]);
    }),
    () => one("everything drafted", { trial: "drafts" }),
    () => one("", { trial: "today" }, async (room) => {
      const { late, never } = await everyView(found, room, over, [], VIEWS_MAX, shown);
      missed.push(...late);
      unled.push(...never);
    }),
    () => told(),
    () => one("no records", { trial: "empty" }, async (room) => {
      // a name out of the records that stands there without them was typed into the page
      const all = await Promise.race([names, new Promise<null>((done) => setTimeout(() => done(null), 4000))]);
      const said = all && (all.length ? await room.ask<{ stand?: string[] }>("says", { names: all }) : { stand: [] });
      if (said?.stand) found.add("typed_in", "", said.stand);
      else found.partly("typed_in", LATE);
    }),
    () => one("300 records", { trial: "many" }),
    () => one("a field missing", { trial: "gaps" }),
    () => one(by, { trial: "today", ...other }, async (room) => {
      // what is laid out stands there by either light; only its colours are looked at twice
      const { late } = await everyView(found, room, over, (Object.keys(LOOKS) as LookName[]).filter((n) => n !== "pale"), VIEWS_MAX, undefined, by);
      if (late.length) found.partly("pale", `${LATE}, ${by}: ${late.join(" | ")}`);
    }),
    () => one("odd words", { trial: "odd" }, undefined, DESK, ["small", "cut", "broken", "lying", "pale", "unmarked"]), // names of a hundred letters everywhere at once: no project is like that
  ];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = work.shift(); next; next = work.shift()) await next();
  }));
  const all = found.all();
  if (rooms.room.length) all.push(...(["room", "goes", "stands"] as const).map((check) => ({ check, ok: "yes" as const, line: rooms[check].join(" | ") })));
  if (shown.home) all.push({ check: "shown", ok: "yes", line: JSON.stringify(shown) });
  if (missed.length) all.push({ check: "views", ok: "not_tried", line: `Not looked at: ${missed.join(" | ")}` });
  if (unled.length) all.push({ check: "places", ok: "not_tried", line: `No press leads there today: ${unled.join(" | ")}` });
  return { found: all, seconds: Math.round((performance.now() - from) / 100) / 10 };
}
