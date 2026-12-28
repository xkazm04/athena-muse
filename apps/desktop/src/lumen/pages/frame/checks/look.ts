// Before a page is shown: what can be seen to be wrong with it, on its own records and on changed ones, in every size and
// light it will stand in. Beside the plain view, and never longer than LOOK_S: what was not reached says so.

import type { PageFinding, PageShowBody } from "../../../../lib/contract";
import { openRoom, roomOf, type Eye, type Room, type Size } from "./room";

export const LOOK_S = 12;
/** So many pages stand at once: more of them only wait for each other. */
const AT_ONCE = 3;

/** What one look finds, by the names of checks.js. */
export interface Seen {
  small: string[]; marks: string[]; cut: string[]; broken: string[]; lying: string[]; pale: string[]; bad: string[]; nameless: string[];
  lists: string[]; figures: string[]; unmarked: string[]; typedIn: string[]; minus: string[]; markup: string[]; wide: number; many: number; failed?: string;
}
/** Each check: its name in `PageFinding`, and what she is told when it fails, to mend by. */
export const LOOKS = {
  errors: "The page threw an error",
  hangs: "The page did not come up, or stopped answering",
  unpressed: "The page writes or sends by itself, without a press",
  small: "Words under 13 px, or marks under 12",
  cut: "Words are cut off",
  broken: "A word is broken in the middle",
  lying: "Words lie on each other",
  pale: "Words are too pale against what is behind them (4.5:1 at least)",
  nameless: "A control has no name",
  wide: "The page is wider than the window",
  bad: "A word a program left behind stands on the page",
  lists: "A signed list differs from its rule",
  figures: "A signed figure differs from its rule",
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

const SEEN: [LookName, keyof Seen][] = [["small", "small"], ["small", "marks"], ["cut", "cut"], ["broken", "broken"], ["lying", "lying"], ["pale", "pale"], ["nameless", "nameless"], ["bad", "bad"], ["lists", "lists"], ["figures", "figures"], ["unmarked", "unmarked"], ["typed_in", "typedIn"], ["minus", "minus"], ["markup", "markup"]];

/** Puts one look under its checks. `but`: what does not count here. */
export function put(found: Findings<LookName>, where: string, seen: Seen | null, room: Room, but: readonly LookName[] = []): void {
  if (!seen || seen.failed) return found.add("hangs", where, [seen?.failed ?? "no answer"]);
  found.add("hangs", where, []);
  for (const [name, key] of SEEN) if (!but.includes(name)) found.add(name, where, seen[key] as string[]);
  if (!but.includes("wide")) found.add("wide", where, seen.wide > 1 ? [`by ${seen.wide} px`] : []);
  heard(found, where, room);
}
export function heard(found: Findings<LookName>, where: string, room: Room): void {
  found.add("errors", where, room.heard.flatMap((m) => (m.type === "error" ? [m.words] : [])));
  found.add("unpressed", where, room.heard.flatMap((m) => (m.type === "unpressed" ? [m.of] : m.type === "act" ? ["a record"] : [])));
}

const DESK = roomOf(1440, 900), SMALL = roomOf(1280, 720), WIDE = roomOf(1920, 1080), LARGE = roomOf(1280, 720, 16 / 14);

export async function look(eye: Eye, seconds = LOOK_S): Promise<{ found: PageFinding[]; seconds: number }> {
  const from = performance.now(), over = () => performance.now() - from > seconds * 1000 || !!eye.signal?.aborted;
  const found = new Findings<LookName>(LOOKS), missed: string[] = [];
  const see = (room: Room, first = false) => room.ask<Seen>("look", { first });
  const other: Partial<PageShowBody> = { look: eye.show.look === "dark" ? "light" : "dark", dress: {} };
  const one = async (where: string, body: Partial<PageShowBody>, more?: (room: Room) => Promise<void>, size: Size = DESK, but: readonly LookName[] = []) => {
    if (over()) return void missed.push(where);
    const room = await openRoom(eye, body, size);
    if (!room) return found.add("hangs", where, ["it did not come up"]);
    try {
      put(found, where, await see(room, !where), room, but);
      if (more) await more(room);
    } finally {
      room.end();
    }
  };
  const work: (() => Promise<void>)[] = [
    () => one("", { trial: "today" }, async (room) => {
      for (const [where, size] of [["1280 x 720", SMALL], ["1920 x 1080", WIDE], ["large letters", LARGE]] as const) {
        if (over()) return void missed.push(where);
        room.size(size);
        put(found, where, await see(room), room);
      }
      // a page in one language turned round: what falls apart is laid out by left and right
      room.size(DESK);
      await room.ask("turn", { dir: document.documentElement.dir === "rtl" ? "ltr" : "rtl" });
      put(found, "right to left", await see(room), room, ["small", "pale", "nameless", "bad", "lists", "figures", "unmarked", "typed_in", "minus"]);
    }),
    () => one("everything drafted", { trial: "drafts" }),
    () => one("no records", { trial: "empty" }),
    () => one("300 records", { trial: "many" }),
    () => one("a field missing", { trial: "gaps" }),
    () => one(`by ${other.look === "light" ? "day" : "night"}`, { trial: "today", ...other }),
    () => one("odd words", { trial: "odd" }, undefined, DESK, ["small", "cut", "broken", "lying", "pale", "unmarked"]), // names of a hundred letters everywhere at once: no project is like that
  ];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = work.shift(); next; next = work.shift()) await next();
  }));
  const all = found.all();
  if (missed.length) all.push({ check: "views", ok: "not_tried", line: `Not looked at in time: ${missed.join(" | ")}` });
  return { found: all, seconds: Math.round((performance.now() - from) / 100) / 10 };
}
