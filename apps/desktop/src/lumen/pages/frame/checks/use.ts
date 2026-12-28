// After it is shown: the page is used, on a copy, as an impatient person would. In the order of what does most harm, and never
// longer than USE_S; what was not reached is `not_tried` and the person is told.

import type { PageFinding } from "../../../../lib/contract";
import { Findings, heard, LOOKS, put, type LookName, type Seen } from "./look";
import { openRoom, roomOf, type Eye, type Room } from "./room";

export const USE_S = 45;
/** Two presses in one place: a hand that shakes, and one that was not sure. */
const AGAIN_MS = [20, 300] as const;
/** What people write into a field that waits for a number, a day or a name. */
const ODD = ["about ten", "next Friday", ""] as const;
const LATER = [30, 400] as const;
const ROOM = roomOf(1440, 900);
/** So many of one sort of control are pressed: the rest are the same with another name on them. */
const OF_A_SORT = 1;
const DEEP = 3;
/** So many copies of the page are used side by side. */
const HANDS = 3;

export const USES = {
  second: "A second press in the same place changes something else",
  entries: "An odd or an empty entry is not answered",
  several: "One press and its Undo do not bring back what was there",
  later: "Days later the page is wrong",
  leaves: "What leaves the page is not what stands on it",
  dragging: "What can be dragged is not moved by hand or not by keyboard",
  idle: "Left alone, the page writes or sends by itself",
  walk: "Using the page breaks it",
} as const;
type UseName = keyof typeof USES;

interface Control { sort: string; n: number; name: string; typed: boolean; row: boolean; digits: boolean; tag: string; drag: boolean }
interface Moved { changed: string[]; made: string[]; gone: string[] }
interface Pressed { missing?: true; failed?: string; first: Moved; says: string; others?: string[]; look?: Seen; open?: boolean; back?: boolean; stays?: string[] }
interface Typed { missing?: true; failed?: string; did: Moved; zeros: string[]; silent: boolean; gone: string[]; says: string }
interface Dragged { missing?: true; failed?: string; says: string; hand: boolean; keys: boolean; pressed?: boolean }
interface Way { on: Control; path: Control[] }

const none = (m: Moved) => !m.changed.length && !m.made.length && !m.gone.length;

export async function tryOut(eye: Eye, seconds = USE_S): Promise<{ found: PageFinding[]; seconds: number }> {
  const from = performance.now(), over = () => performance.now() - from > seconds * 1000 || !!eye.signal?.aborted;
  const found = new Findings<UseName>(USES);
  const some = (all: Control[], known: Map<string, number>, path: Control[] = []): Way[] => all.flatMap((on) => {
    // on the rows of records the same control stands again and again; elsewhere its name tells it from the next
    const sort = on.row ? on.sort : `${on.sort} ${on.name.replace(/[\d.,:/]+/g, "")}`, n = known.get(sort) ?? 0;
    if (n >= OF_A_SORT) return [];
    known.set(sort, n + 1);
    return [{ on, path }];
  });

  let base: Seen | null = null; // the page before anything was pressed
  // what a press opens is a place of its own: its fields and presses are tried too, a level at a time
  const press: Way[] = [], type: Way[] = [], again: Way[] = [], opens: Way[] = [];
  let wrote = false;
  const name = (w: Way) => [...w.path, w.on].map((c) => `"${c.name}"`).join(", then ");
  /** One hand, on a copy of the page of its own. */
  const aHand = () => {
    let room: Room | null = null;
    const fresh = async (path: readonly Control[] = []) => {
      room?.end();
      room = await openRoom(eye, { trial: "today" }, ROOM);
      for (const on of path) await room?.ask("press", { on });
      return room;
    };
    /** Errors and writing by itself since the last try. */
    const cries = () => (room?.since() ?? []).flatMap((m) => (m.type === "error" ? [`error: ${m.words}`] : m.type === "unpressed" ? [`wrote ${m.of} after the press was over`] : []));
    const list = async () => (await room?.ask<{ controls: Control[] }>("list"))?.controls ?? [];
    const pressed = async (w: Way) => {
      await fresh(w.path);
      const r = await room?.ask<Pressed>("press", { on: w.on });
      if (!r) return found.add("walk", "", [`${name(w)}: the page stopped answering`]);
      if (r.missing || r.failed) return;
      if (!none(r.first)) wrote = true;
      // where one press did nothing at all, a second one has nothing to come upon
      if (!none(r.first) || r.open) again.push(w);
      found.add("walk", "", cries().map((c) => `${name(w)}: ${c}`));
      if (!none(r.first)) found.add("several", "", [...(r.back ? [] : [`${name(w)}: records are not what they were`]), ...(r.back && !w.path.length && r.stays?.length ? [`${name(w)}: after Undo the page no longer says "${r.stays[0]}"`] : [])]);
      const seen = new Findings<LookName>(LOOKS);
      const stood = base;
      if (r.look && stood) {
        put(seen, "", { ...r.look, ...Object.fromEntries((["cut", "lying", "broken", "pale", "bad", "nameless", "lists", "figures", "unmarked", "minus"] as const).map((k) => [k, r.look![k].filter((t) => !stood[k].includes(t))])), wide: r.look.wide > stood.wide + 1 ? r.look.wide : 0, small: [], marks: [] } as Seen, { ...room!, heard: [] });
        found.add("walk", "", seen.all().flatMap((f) => (f.ok === "no" ? [`${name(w)}: ${f.line}`] : [])));
      }
      for (const m of room?.since() ?? []) if (m.type === "propose" || m.type === "out" || m.type === "ask") await leaves(w, m);
      if (r.open && none(r.first) && w.path.length < DEEP - 1) opens.push(w);
    };
    const leaves = async (w: Way, m: ReturnType<Room["since"]>[number]) => {
      const says: string[] = [];
      if (m.type === "propose") {
        if (!m.words.trim()) says.push("the message is empty");
        if (!m.to.trim()) says.push("it does not say to whom");
        says.push(...programs([m.what, m.to, m.words, ...m.checks].join("\n")));
      }
      if (m.type === "ask") says.push(...(m.words.trim() ? programs(m.words) : ["the question is empty"]));
      if (m.type === "out") {
        const l = m.leaving, text = l.as === "calendar" ? l.days.map((d) => d.title).join("\n") : l.as === "table" ? [l.head, ...l.rows].map((r) => r.join("\t")).join("\n") : l.body;
        if (!text.trim()) says.push("what is taken away is empty");
        says.push(...programs(text));
        if (l.list) says.push(...((await room?.ask<{ wrong?: string[] }>("carries", { list: l.list, text }))?.wrong ?? []));
      }
      found.add("leaves", "", says.map((s) => `${name(w)}: ${s}`));
    };

    const twice = async (w: Way) => {
      for (const again of AGAIN_MS) {
        if (over()) return;
        await fresh(w.path);
        const r = await room?.ask<Pressed>("press", { on: w.on, again });
        found.add("walk", "", cries().map((c) => `${name(w)} pressed twice: ${c}`));
        if (r?.others) found.add("second", "", r.others.length ? [`${name(w)} pressed twice also changes ${r.others[0]}`] : []);
      }
    };
    const enter = async (w: Way) => {
      for (const words of ODD) {
        if (over()) return;
        if (w.on.digits && words) continue; // the browser lets no letter into it
        await fresh(w.path);
        const r = await room?.ask<Typed>("type", { on: w.on, words });
        if (!r || r.missing || r.failed) continue;
        const what = words ? `"${words}"` : "nothing";
        found.add("entries", "", [
          ...cries().map((c) => `${name(w)}, ${what} typed: ${c}`),
          ...r.zeros.slice(0, 1).map((z) => `${name(w)}, ${what} typed: a 0 is written (${z})`),
          ...r.gone.slice(0, 1).map(() => `${name(w)}, ${what} typed: a record is taken out`),
          ...(r.silent && words ? [`${name(w)}, ${what} typed: it is dropped without a word`] : []),
        ]);
      }
    };

    const ask = <T,>(what: string, more?: Record<string, unknown>, ms?: number) => room?.ask<T>(what, more, ms) ?? Promise.resolve(null);
    return { fresh, cries, list, ask, pressed, twice, enter, end: () => room?.end() };
  };
  const hands = Array.from({ length: HANDS }, aHand), first = hands[0]!;

  const idle = await openRoom(eye, { trial: "today" }, ROOM);
  try {
    if (!(await first.fresh())) {
      found.add("walk", "", ["it did not come up"]);
      return { found: found.all(), seconds: Math.round((performance.now() - from) / 100) / 10 };
    }
    const known = new Map<string, number>(), rest = some(await first.list(), known);
    base = await first.ask<Seen>("look");
    press.push(...rest.filter((w) => !w.on.typed && w.on.tag !== "SELECT"));
    type.push(...rest.filter((w) => w.on.typed));
    // each has its share of the time, so that no page with a hundred presses keeps the rest from being tried
    const reach = async (all: Way[], act: "pressed" | "twice" | "enter", share: number) => {
      const end = performance.now() + share * seconds * 1000;
      await Promise.all(hands.map(async (h) => {
        while (all.length && !over() && performance.now() < end) await h[act](all.shift()!);
      }));
    };
    // 1. one press, what it leaves behind and its Undo; what is taken away is heard on the way
    await reach(press, "pressed", 0.3);
    // 2. a second press in the same place, where the first one did something
    await reach(again, "twice", 0.3);
    // 3. odd and empty entries
    await reach(type, "enter", 0.15);
    // 4. days later
    for (const later of LATER) {
      if (over()) break;
      const then = await openRoom(eye, { trial: "today", later }, ROOM), seen = new Findings<LookName>(LOOKS);
      if (!then) {
        found.add("later", `${later} days later`, ["it did not come up"]);
        continue;
      }
      put(seen, "", await then.ask<Seen>("look"), then, ["small", "nameless", "typed_in"]);
      heard(seen, "", then);
      found.add("later", `${later} days later`, seen.all().flatMap((f) => (f.ok === "no" ? [f.line!] : [])));
      then.end();
    }
    // 5. what is dragged
    if (!over()) {
      await first.fresh();
      const [on] = (await first.list()).filter((c) => c.drag), r = on ? await first.ask<Dragged>("drag", { on }, 9000) : null;
      if (r && !r.missing && !r.failed) found.add("dragging", "", [...(r.hand ? [] : [`"${on!.name}" goes nowhere by hand`]), ...(r.keys || r.pressed ? [] : [`"${on!.name}" cannot be moved by keyboard`]), ...first.cries().map((c) => `"${on!.name}": ${c}`)]);
      else if (!on) found.add("dragging", "", []);
    }
    // 6. the walk goes on into what the presses open, with whatever time is left
    while (!over() && (press.length || again.length || type.length || opens.length)) {
      await reach(press, "pressed", 1);
      await reach(again, "twice", 1);
      await reach(type, "enter", 1);
      for (const w of opens.splice(0)) {
        if (over()) {
          opens.push(w);
          break;
        }
        await first.fresh([...w.path, w.on]);
        for (const next of some(await first.list(), known, [...w.path, w.on])) (next.on.typed ? type : press).push(next);
      }
    }
    if (again.length) found.partly("second", `${again.length} controls were not pressed twice in time`);
    if (type.length) found.partly("entries", `${type.length} fields were not tried in time`);
    const waits = press.length + opens.length;
    if (waits) for (const n of ["walk", "several"] as const) found.partly(n, `${waits} controls were not pressed in time`);
    if (!wrote && !over()) for (const n of ["several", "second"] as const) found.add(n, "", []);
    if (!over()) for (const n of ["entries", "leaves"] as const) found.add(n, "", []);
    if (idle) found.add("idle", "", idle.heard.flatMap((m) => (m.type === "act" || m.type === "unpressed" || m.type === "ask" || m.type === "out" || m.type === "propose" ? [m.type === "unpressed" ? m.of : m.type] : [])));
  } finally {
    for (const h of hands) h.end();
    idle?.end();
  }
  return { found: found.all(), seconds: Math.round((performance.now() - from) / 100) / 10 };
}

/** Words of a program in what leaves: nobody outside knows a key or an undefined. */
function programs(text: string): string[] {
  const l = /\b(?:undefined|NaN|null|Invalid Date)\b|\[object |\$\{/.exec(text);
  return l ? [`it says "${l[0].trim()}"`] : [];
}
