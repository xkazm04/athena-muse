// What the ways to show her memory are drawn from: which facts are asked for and in what order, what they are about, when
// they were kept, how far they go, and where each stands. All of it is worked out here from the facts themselves.

import { CORE, type MemoryRow } from "../../../../../lib/contract";

/** A word as it is looked for: without its accents, small. */
export const plain = (words: string): string => words.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const splits = (words: string): string[] => plain(words).split(/\s+/).filter(Boolean);
/** Every word of what is typed is in its line, or in what it was before. */
export function hasWords(fact: MemoryRow, typed: string): boolean {
  const line = plain(`${fact.line} ${fact.was?.line ?? ""}`);
  return splits(typed).every((w) => line.includes(w));
}

/** Who finds a fact about the person: nobody but the two of them, one project, or all of them. */
export type Reach = "us" | "one" | "all";
export const REACHES: readonly Reach[] = ["us", "one", "all"];
export const reachOf = (fact: MemoryRow): Reach => (fact.personal ? "us" : fact.about !== undefined ? "one" : "all");

// ---------- the table ----------

export type Which = "" | "always" | "changed";
export interface Sieve {
  /** A project's id. */
  space: string;
  reach: Reach | "";
  by: NonNullable<MemoryRow["by"]> | "";
  which: Which;
}
export const ALL: Sieve = { space: "", reach: "", by: "", which: "" };
export type Column = "line" | "place" | "by" | "created";
export interface Order {
  by: Column;
  up: boolean;
}
export const NEWEST: Order = { by: "created", up: false };

export function sifted(facts: readonly MemoryRow[], sieve: Sieve): MemoryRow[] {
  return facts.filter(
    (f) =>
      (!sieve.space || f.space_id === sieve.space) &&
      (!sieve.reach || reachOf(f) === sieve.reach) &&
      (!sieve.by || f.by === sieve.by) &&
      (sieve.which !== "always" || !!f.always) &&
      (sieve.which !== "changed" || !!f.was),
  );
}
/** `placeOf`: what stands in the column between the words and where they come from. Of equals the newest is first. */
export function ordered(facts: readonly MemoryRow[], order: Order, placeOf: (fact: MemoryRow) => string, byOf: (fact: MemoryRow) => string): MemoryRow[] {
  const word = { line: (f: MemoryRow) => f.line, place: placeOf, by: byOf, created: (f: MemoryRow) => f.created }[order.by];
  const way = order.up ? 1 : -1;
  return [...facts].sort((a, b) => way * word(a).localeCompare(word(b), undefined, { numeric: true }) || b.created.localeCompare(a.created));
}

/** The page `at` of so many, `size` on each: a page that is there no more is the last one. */
export function paged<T>(all: readonly T[], size: number, at: number): { rows: readonly T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(all.length / size));
  const page = Math.min(Math.max(0, at), pages - 1);
  const rows = all.slice(page * size, (page + 1) * size);
  return { rows, page, pages, from: rows.length ? page * size + 1 : 0, to: page * size + rows.length };
}

/** The facts of each project, the newest first, as they come. */
export function bySpace(facts: readonly MemoryRow[]): Map<string, MemoryRow[]> {
  const out = new Map<string, MemoryRow[]>();
  for (const f of facts) {
    if (f.space_id === CORE) continue;
    const had = out.get(f.space_id);
    if (had) had.push(f);
    else out.set(f.space_id, [f]);
  }
  return out;
}

// ---------- through time ----------

const DAY = 86_400_000;
/** What is new has more room than what is old: a week of now is as wide as months of long ago. */
const NEAR_DAYS = 7;
/** Where a moment stands between the oldest (0) and now (1). */
export function placeIn(at: number, oldest: number, now: number): number {
  const far = Math.log1p(Math.max(1, (now - oldest) / DAY) / NEAR_DAYS);
  return Math.min(1, Math.max(0, 1 - Math.log1p(Math.max(0, now - at) / DAY / NEAR_DAYS) / far));
}
const STEPS = [
  [7, 1, "week"],
  [30, 1, "month"],
  [91, 3, "month"],
  [365, 1, "year"],
  [730, 2, "year"],
  [1461, 4, "year"],
  [2922, 8, "year"],
] as const;
interface Tick {
  at: number;
  n: number;
  unit: "week" | "month" | "year";
}
/** The marks of the time over the threads: the ones that are not older than what is kept, each at least `apart` (a share of
 *  the width) from now and from the one before. */
export const ticksOf = (oldest: number, now: number, apart: number): Tick[] =>
  STEPS.filter(([days]) => now - days * DAY > oldest)
    .map(([days, n, unit]) => ({ at: placeIn(now - days * DAY, oldest, now), n, unit }))
    .reduce<Tick[]>((all, x) => ((all[all.length - 1]?.at ?? 1) - x.at >= apart ? [...all, x] : all), []);

/** Marks that would lie on each other stand beside it: for each, by how many lanes from the middle. `gap` is a share of the width. */
export function lanesOf(at: readonly number[], gap: number, lanes: number): number[] {
  const ends = new Array<number>(Math.max(1, lanes)).fill(-Infinity);
  const order = at.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(at.length).fill(0);
  for (const [x, i] of order) {
    let lane = ends.findIndex((end) => x - end >= gap);
    if (lane < 0) lane = ends.indexOf(Math.min(...ends));
    ends[lane] = x;
    out[i] = lane % 2 ? -(lane + 1) / 2 : lane / 2;
  }
  return out;
}

// ---------- by what they are about ----------

export interface Subject {
  /** Its word as it is compared. */
  key: string;
  word: string;
  /** Somebody or some place, by its large letter. */
  name: boolean;
  ids: ReadonlySet<string>;
}

/** Words that tell nothing by themselves. In another language than these two, what stands everywhere or is short is left out. */
const SMALL = new Set(
  (
    "a about above badly big borrowed breaks gave hears met side after again against all almost alone along already also always am an and another any anybody anything are around as ask asked asks at away back be because been before being below best better between both but by call called can cannot come comes could did different do does doing done dont down each early either else end enough even ever every everything few first for from get gets give gives go goes going gone good got had has have having he her here hers him his how i if in into is it its just keep keeps kind know knows last late later least left less let like liked likes little long look looks lot made make makes many may me mine more most much must my need needs never new next no nobody none nor not nothing now of off often old on once one only onto or other others our out over own past put rather read reads really right said same say says see sees shall she should since so some somebody something still such take takes talk tell than that the their them then there these they thing things this those though three through time times to together told too took twice two under until up upon us use used using very want wanted wants was way we well were what when where which while who whole whom whose why will with without word words would write writes yes yet you your yours yourself " +
    "في من على إلى عن مع هذا هذه ذلك تلك التي الذي كل أن إن أو ما لا لم لن قد كان كانت هو هي أنت أنا نحن هم ثم بعد قبل عند بين حين حتى أي غير بلا كما إذا"
  )
    .split(" ")
    .map(plain),
);
/** So few are read as they are. */
const FEW = 12;
/** A word in more of them than this share says nothing of any. */
const EVERYWHERE = 0.22;
const SHORT = 3;

const keyOf = (word: string): string => {
  const w = plain(word).replace(/['’]s?$/, "").replace(/^ال(?=..)/, "");
  return w.length > SHORT + 1 && /[a-z]s$/.test(w) && !w.endsWith("ss") ? w.slice(0, -1) : w;
};

/** What the facts are about, from the words that come back in them: the most frequent `most`, by their names. Fewer than
 *  a dozen facts have none: they are read as they are. */
export function subjectsOf(facts: readonly MemoryRow[], most: number): Subject[] {
  if (facts.length <= FEW) return [];
  const found = new Map<string, { ids: Set<string>; forms: Map<string, number>; large: boolean; small: boolean }>();
  for (const f of facts) {
    let begins = true;
    for (const m of f.line.matchAll(/(\p{L}[\p{L}\p{M}'’-]*)|([.!?:؟])/gu)) {
      if (m[2]) {
        begins = !/\bDr\.?$/.test(f.line.slice(0, m.index + 1));
        continue;
      }
      const word = m[1]!;
      const key = keyOf(word);
      const large = /^\p{Lu}/u.test(word);
      if (!SMALL.has(key) && !SMALL.has(plain(word)) && key.length >= SHORT) {
        const it = found.get(key) ?? { ids: new Set<string>(), forms: new Map<string, number>(), large: false, small: false };
        found.set(key, it);
        it.ids.add(f.id);
        const form = word.replace(/['’]s?$/, "");
        it.forms.set(form, (it.forms.get(form) ?? 0) + 1);
        if (!large) it.small = true;
        else if (!begins) it.large = true;
      }
      begins = false;
    }
  }
  return [...found]
    .filter(([, it]) => it.ids.size > 1 && it.ids.size <= Math.max(3, facts.length * EVERYWHERE))
    .sort((a, b) => b[1].ids.size - a[1].ids.size || a[0].localeCompare(b[0]))
    .slice(0, most)
    .map(([key, it]) => {
      const name = it.large && !it.small;
      const forms = [...it.forms].filter(([w]) => name || !/^\p{Lu}/u.test(w)).sort((a, b) => b[1] - a[1]);
      return { key, name, word: forms[0]?.[0] ?? [...it.forms.keys()][0]!.toLocaleLowerCase(), ids: it.ids };
    })
    .sort((a, b) => a.word.localeCompare(b.word));
}
/** How large a word is written, 1 to 5, by how many facts it is in. */
export const sizeOf = (n: number, most: number): number => 1 + Math.round(4 * Math.sqrt((n - 1) / Math.max(1, most - 1)));

// ---------- how far they go ----------

/** The rings, as shares of the way from the middle to the edge: where each begins, and where it ends. */
export const RINGS: Record<Reach, readonly [number, number]> = { us: [0.5, 0.56], one: [0.685, 0.715], all: [0.835, 0.985] };
/** A dot has so much room, and no less. */
const ROOM = 19;
const LEAST = 9;

export interface Dot {
  fact: MemoryRow;
  reach: Reach;
  x: number;
  y: number;
}
/** Every fact on the ring of those who find it, the newest at the top and the others after it with the clock; on more
 *  than one circle where one is too short. Answers how much room each has, too. */
export function ringsOf(facts: readonly MemoryRow[], rx: number, ry: number): { dots: Dot[]; room: number } {
  const around = (share: number) => Math.PI * (rx + ry) * share;
  const holds = (circles: readonly number[], room: number) => circles.reduce((n, c) => n + Math.floor(around(c) / room), 0);
  const of = Object.fromEntries(REACHES.map((r) => [r, facts.filter((f) => reachOf(f) === r)])) as Record<Reach, MemoryRow[]>;
  // no more circles than are needed, side by side in the ring
  const circles = (reach: Reach, room: number) => {
    const [from, to] = RINGS[reach];
    const most = 1 + Math.max(0, Math.floor(((to - from) * Math.min(rx, ry)) / room));
    for (let n = 1; ; n++) {
      const all = Array.from({ length: n }, (_, i) => (n === 1 ? (from + to) / 2 : to - (i * (to - from)) / (n - 1)));
      if (n >= most || holds(all, room) >= of[reach].length) return all;
    }
  };
  const fits = (room: number) => REACHES.every((r) => holds(circles(r, room), room) >= of[r].length);
  let room = ROOM;
  while (room > LEAST && !fits(room)) room--;
  const dots = REACHES.flatMap((reach) => {
    const lanes = circles(reach, room);
    const longest = lanes.map(around);
    const total = longest.reduce((a, b) => a + b, 0);
    let from = 0;
    return lanes.flatMap((share, i) => {
      const last = i === lanes.length - 1;
      const n = last ? of[reach].length - from : Math.round((of[reach].length * longest[i]!) / total);
      const rows = of[reach].slice(from, from + n);
      from += n;
      return rows.map((fact, k) => {
        const turn = (2 * Math.PI * k) / Math.max(1, rows.length) - Math.PI / 2;
        return { fact, reach, x: rx * share * Math.cos(turn), y: ry * share * Math.sin(turn) };
      });
    });
  });
  return { dots, room };
}
