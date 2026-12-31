// How all the projects stand, for the versions of their page (ADR 0197). Pure: the store's projects and Home's
// one read in, groups out. What she judged comes from her reading; what waits, what is new and when a project was used is
// counted by the daemon. A project without a reading, and one without a road, say so and are never shown as 0.

import type { HomeView, ReadingStep, SpaceSummary, Turn } from "../../../lib/contract";
import { usedAt } from "../../../main/store";

/** What a project asks for by itself: it waits on the person, it moves, nobody touched it for four weeks, or it is over. */
export type Life = "waits" | "moves" | "asleep" | "over";

export interface Item {
  id: string;
  space: SpaceSummary;
  name: string;
  /** What stands in brackets at the end of its name, which is shown smaller: "(simulated)". */
  mark: string;
  /** What it cost, beside the name, while the sky shows that (money.ts). */
  costs?: string;
  life: Life;
  /** So much waits on the person there, and so much was found that nobody has looked at. */
  waits: number;
  finds: number;
  /** She works there at this moment. */
  going: boolean;
  /** Her sentence; "" when she has not read it. */
  stand: string;
  steps: readonly ReadingStep[];
  /** How many steps are done, and which one is now; -1: none is. */
  done: number;
  now: number;
  began: number;
  used: number;
}

export interface Group {
  /** Its name; "" for the projects she has not read, which come last. */
  name: string;
  items: Item[];
  waits: number;
}

const MARK = /^(.*\S)\s*(\([^()]*\))$/su;
/** A name, and what stands in brackets at its end. */
export function nameParts(name: string): [name: string, mark: string] {
  const m = MARK.exec(name.trim());
  return m ? [m[1]!, m[2]!] : [name, ""];
}

/** Four weeks. */
const ASLEEP = 28 * 86_400_000;
/** What waits comes first, whatever the phase; a project nobody used for ASLEEP, with nothing new in it, sleeps. */
export function lifeOf(space: SpaceSummary, now: number, going = false): Life {
  if (space.pending?.total) return "waits";
  if (going) return "moves";
  if (space.phase === "closed" || space.phase === "delivered") return "over";
  return space.finds || now - Date.parse(usedAt(space)) < ASLEEP ? "moves" : "asleep";
}

export function itemOf(space: SpaceSummary, now: number, home: Pick<HomeView, "going"> | null = null): Item {
  const [name, mark] = nameParts(space.name);
  const steps = space.reading?.steps ?? [];
  const going = home?.going.some((m) => m.space_id === space.id) ?? false;
  return {
    id: space.id,
    space,
    name,
    mark,
    life: lifeOf(space, now, going),
    waits: space.pending?.total ?? 0,
    finds: space.finds ?? 0,
    going,
    stand: space.reading?.stand ?? "",
    steps,
    done: steps.filter((s) => s.state === "done").length,
    now: steps.findIndex((s) => s.state === "now"),
    began: Date.parse(space.created),
    used: Date.parse(usedAt(space)),
  };
}

const ORDER: Record<Life, number> = { waits: 0, moves: 1, asleep: 2, over: 3 };
/** What needs the person first, then what moves, and within each the one used last. */
export const byNeed = (a: Item, b: Item): number => ORDER[a.life] - ORDER[b.life] || b.used - a.used;

/** The groups she named, or the person: first those with the most that waits, then the larger ones. */
export function groupsOf(items: readonly Item[]): Group[] {
  const by = new Map<string, Item[]>();
  for (const item of items) {
    const name = item.space.reading?.category ?? "";
    by.set(name, [...(by.get(name) ?? []), item]);
  }
  return [...by]
    .map(([name, all]) => ({ name, items: all.sort(byNeed), waits: all.reduce((n, i) => n + i.waits, 0) }))
    .sort((a, b) => Number(a.name === "") - Number(b.name === "") || b.waits - a.waits || b.items.length - a.items.length || a.name.localeCompare(b.name));
}

export interface Sum {
  /** Projects that are not over, those of them that wait, and all the things that wait there. */
  open: number;
  waiting: number;
  waits: number;
  asleep: number;
  over: number;
}
export function sumOf(items: readonly Item[]): Sum {
  const n = (life: Life) => items.filter((i) => i.life === life).length;
  return { open: items.length - n("over"), waiting: n("waits"), waits: items.reduce((all, i) => all + i.waits, 0), asleep: n("asleep"), over: n("over") };
}

/** The order the eye has them in, for the key that goes on to the next one. */
export const inOrder = (groups: readonly Group[]): Item[] => groups.flatMap((g) => g.items);

/** The one after or before, round the end. */
export function nextTo(all: readonly Item[], id: string, by: 1 | -1): Item | undefined {
  const at = all.findIndex((i) => i.id === id);
  return at < 0 ? all[0] : all[(at + by + all.length) % all.length];
}

/** The road with the place that is now moved to `at`: what stands before it is done, what comes after it is ahead. */
export const nowAt = (steps: readonly ReadingStep[], at: number): ReadingStep[] => steps.map((s, i) => ({ text: s.text, state: i < at ? "done" : i === at ? "now" : "ahead" }));

/** What can be kept of a road that was written over: no empty step, no space at the ends. */
export function cleanSteps(steps: readonly ReadingStep[], most: number): ReadingStep[] {
  const kept = steps.map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim().slice(0, most) })).filter((s) => s.text);
  let now = false;
  return kept.map((s) => {
    if (s.state !== "now") return s;
    const first = !now;
    now = true;
    return first ? s : { ...s, state: "ahead" };
  });
}

/** What was said last in a project. */
export interface Last {
  asked: string;
  /** Her answer; "" when she gave none, and `stopped` says why where that was kept. */
  text: string;
  stopped: string;
  at: number;
}
/** The last question of the person and her answer to it, but for what was asked on this page: that stands there already. */
export function lastTalk(turns: readonly Turn[], here: readonly string[]): Last | null {
  const known = [...here];
  for (let i = turns.length - 1; i >= 0; i--) {
    const q = turns[i]!;
    if (q.role !== "person") continue;
    const is = known.lastIndexOf(q.text);
    if (is >= 0) {
      known.splice(is, 1);
      continue;
    }
    const after = turns.slice(i + 1);
    const next = after.findIndex((x) => x.role !== "athena");
    const reply = after.find((x) => x.role === "athena" && x.answers === q.id) ?? (next < 0 ? after : after.slice(0, next)).find((x) => !x.answers);
    return { asked: q.text, text: reply?.text ?? "", stopped: reply?.stopped ?? "", at: Date.parse(q.created) };
  }
  return null;
}

/** Which first questions fit how it stands (words.ts asks them). */
export type FirstAsk = "wait" | "lie" | "step" | "after" | "new" | "where" | "again" | "close" | "learned" | "use" | "about" | "need";
export function firstAsks(item: Item): FirstAsk[] {
  if (item.life === "over") return ["learned", "use", "about"];
  if (!item.stand && !item.steps.length) return ["about", "need", "close"];
  if (item.life === "waits") return item.now >= 0 ? ["wait", "step", "lie"] : ["wait", "lie", "about"];
  if (item.life === "asleep") return ["where", "again", "close"];
  const next: FirstAsk[] = item.now >= 0 ? ["step", "after"] : ["need", "about"];
  return item.finds ? ["new", ...next].slice(0, 3) as FirstAsk[] : [...next, "lie"];
}
