// Before a page is shown: what can be seen to be wrong with it, on its own records and on changed ones, in every size and
// light it will stand in. Beside the plain view, and never longer than LOOK_S: what was not reached says so.

import type { PageFinding, PageShowBody } from "../../../../lib/contract";
import { openRoom, roomOf, type Eye, type Room, type Size } from "./room";

/** A check that got no answer did not look. It must never pass for that: a slow computer would let a faulty page through. */
export const LATE = "The page answered too late to tell";

export const LOOK_S = 12;
/** So many pages stand at once: more of them only wait for each other. */
const AT_ONCE = 3;

/** What one look finds, by the names of checks.js. */
export interface Seen {
  small: string[]; marks: string[]; cut: string[]; broken: string[]; lying: string[]; pale: string[]; bad: string[]; raw: string[]; nameless: string[];
  keys: string[]; veiled: string[]; bare: string[]; beside: string[]; turned: string[]; names: string[];
  lists: string[]; figures: string[]; unmarked: string[]; typedIn: string[]; minus: string[]; markup: string[]; wide: number; many: number; failed?: string;
}
/** Each check: its name in `PageFinding`, and what she is told when it fails, to mend by. */
export const LOOKS = {
  errors: "The page threw an error",
  hangs: "The page did not come up, or stopped answering",
  unpressed: "The page writes or sends by itself, without a press",
  small: "Words under 15 px, or marks under 13",
  cut: "Words are cut off",
  pushed: "With many records a list of the first view is out of the window",
  broken: "A word is broken in the middle",
  lying: "Words lie on each other, or run into each other",
  pale: "Words are too pale against what is behind them (4.5:1 at least)",
  nameless: "A control has no name",
  keys: "Something acts on a press and the keyboard cannot reach or press it",
  veiled: "Something that cannot be seen lies over a control and takes the press",
  wide: "The page is wider than the window",
  raw: "A day stands there as a machine writes it",
  bad: "A word a program left behind stands on the page",
  lists: "A signed list differs from its rule",
  figures: "A signed figure differs from its rule",
  bare: "A number stands alone and is no signed figure and nothing of the records",
  beside: "The row of a record says the day before or after its own",
  turned: "Words that are read from the right are laid from the left",
  unmarked: "Something Athena drafted stands there without its mark",
  typed_in: "The name of a record is typed into the code",
  markup: "Words out of a record are taken for code",
  minus: "A number of days is below zero",
} as const;
export type LookName = keyof typeof LOOKS;

/** What was found, under its check, each thing once, with where it was seen first. */
export class Findings<N extends string> {
  private readonly lines = new Map<N, string[]>();
  private readonly tried = new Set<N>();
  private readonly unfinished = new Map<N, string>();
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
      return this.tried.has(check) ? { check, ok: "yes" } : { check, ok: "not_tried" };
    });
  }
}

const SEEN: [LookName, keyof Seen][] = [["small", "small"], ["small", "marks"], ["cut", "cut"], ["broken", "broken"], ["lying", "lying"], ["pale", "pale"], ["nameless", "nameless"], ["keys", "keys"], ["veiled", "veiled"], ["bare", "bare"], ["beside", "beside"], ["turned", "turned"], ["bad", "bad"], ["raw", "raw"], ["lists", "lists"], ["figures", "figures"], ["unmarked", "unmarked"], ["typed_in", "typedIn"], ["minus", "minus"], ["markup", "markup"]];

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
  if (!but.includes("wide")) found.add("wide", where, seen.wide > 1 ? [`by ${seen.wide} px`] : []);
  heard(found, where, room);
}
export function heard(found: Findings<LookName>, where: string, room: Room): void {
  found.add("errors", where, room.heard.flatMap((m) => (m.type === "error" ? [m.words] : [])));
  found.add("unpressed", where, room.heard.flatMap((m) => (m.type === "unpressed" ? [m.of] : m.type === "act" ? ["a record"] : [])));
}

/** So many views are opened one after the other, and no deeper than this. */
const VIEWS_MAX = 12, DEEP = 3;
interface Doors { views: string[]; papers: string[]; at: string; ids: string[] }
const nameOf = (id: string) => (id.startsWith("take:") ? id : id.split(":")[0]!);

/** Opens each view once, from what stands there, and each paper. What no press leads to today is named, not guessed. */
async function everyView(found: Findings<LookName>, room: Room, over: () => boolean): Promise<string[]> {
  const home = await room.ask<Doors>("doors");
  if (!home) return ["the views below the first"];
  if (!home.views.length) return [];
  const known = new Set(["home"]), ways: string[][] = [], late: string[] = [];
  const add = (ids: readonly string[], path: string[]) => {
    for (const id of ids) if (path.length < DEEP && !known.has(nameOf(id))) {
      known.add(nameOf(id));
      ways.push([...path, id]);
    }
  };
  add(home.ids, []);
  for (let n = 0; ways.length && n < VIEWS_MAX && !over(); n++) {
    const path = ways.shift()!, id = path.at(-1)!;
    const went = await room.ask<{ at: string }>("go", { path });
    if (!went) late.push(id);
    else if (went.at === id) {
      put(found, id, await room.ask<Seen>("look", {}), room, []);
      const doors = await room.ask<Doors>("doors");
      if (!doors) late.push(`what "${id}" opens`);
      add(doors?.ids ?? [], path);
    } else heard(found, id, room);
  }
  const never = [...home.views, ...home.papers.map((p) => `take:${p}`)].filter((name) => !known.has(name));
  return [...late, ...ways.map((w) => w.at(-1)!), ...never];
}

const DESK = roomOf(1440, 900), SMALL = roomOf(1280, 720), WIDE = roomOf(1920, 1080), LARGE = roomOf(1280, 720, 16 / 14);

export async function look(eye: Eye, seconds = LOOK_S): Promise<{ found: PageFinding[]; seconds: number }> {
  const found = new Findings<LookName>(LOOKS), missed: string[] = [];
  const from = performance.now(), over = () => performance.now() - from > seconds * 1000 || !!eye.signal?.aborted || found.fault(eye.until);
  const see = (room: Room, first = false) => room.ask<Seen>("look", { first });
  const other: Partial<PageShowBody> = { look: eye.show.look === "dark" ? "light" : "dark", dress: {} };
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
  let ahead: (lists: string[] | null) => void = () => {};
  const first = new Promise<string[] | null>((done) => (ahead = done));
  let named: (names: string[] | null) => void = () => {};
  const names = new Promise<string[] | null>((done) => (named = done));
  const work: (() => Promise<void>)[] = [
    () => one("", { trial: "today" }, async (room, seen) => {
      named(seen?.names ?? null);
      ahead((await room.ask<{ inside: { key: string }[] }>("view"))?.inside?.map((l) => l.key) ?? null);
      for (const [where, size] of [["1280 x 720", SMALL], ["1920 x 1080", WIDE], ["large letters", LARGE]] as const) {
        if (over()) return void missed.push(where);
        room.size(size);
        put(found, where, await see(room), room);
      }
      // a page in one language turned round: what falls apart is laid out by left and right. What was put on a line of time by its
      // distance from one side lies on something else then, and no page is ever shown so
      room.size(DESK);
      await room.ask("turn", { dir: document.documentElement.dir === "rtl" ? "ltr" : "rtl" });
      put(found, "right to left", await see(room), room, ["small", "lying", "pale", "nameless", "keys", "veiled", "bare", "beside", "turned", "bad", "lists", "figures", "unmarked", "typed_in", "minus", "raw"]);
    }),
    () => one("everything drafted", { trial: "drafts" }),
    () => one("", { trial: "today" }, async (room) => void missed.push(...(await everyView(found, room, over)))),
    () => one("no records", { trial: "empty" }, async (room) => {
      // a name out of the records that stands there without them was typed into the page
      const all = await Promise.race([names, new Promise<null>((done) => setTimeout(() => done(null), 4000))]);
      const said = all && (all.length ? await room.ask<{ stand?: string[] }>("says", { names: all }) : { stand: [] });
      if (said?.stand) found.add("typed_in", "", said.stand);
      else found.partly("typed_in", LATE);
    }),
    () => one("300 records", { trial: "many" }, async (room) => {
      const stood = await Promise.race([first, new Promise<null>((done) => setTimeout(() => done(null), 4000))]);
      const now = stood && (stood.length ? await room.ask<{ below: { key: string; says: string }[] }>("view") : { below: [] });
      if (now?.below) found.add("pushed", "300 records", now.below.filter((l) => stood!.includes(l.key)).map((l) => l.says));
      else found.partly("pushed", LATE);
    }),
    () => one("a field missing", { trial: "gaps" }),
    () => one(`by ${other.look === "light" ? "day" : "night"}`, { trial: "today", ...other }),
    () => one("odd words", { trial: "odd" }, undefined, DESK, ["small", "cut", "broken", "lying", "pale", "unmarked"]), // names of a hundred letters everywhere at once: no project is like that
  ];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = work.shift(); next; next = work.shift()) await next();
  }));
  const all = found.all();
  if (missed.length) all.push({ check: "views", ok: "not_tried", line: `Not looked at: ${missed.join(" | ")}` });
  return { found: all, seconds: Math.round((performance.now() - from) / 100) / 10 };
}
