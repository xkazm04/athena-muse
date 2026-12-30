// After it is shown: the page is used, on a copy, as an impatient person would. In the order of what does most harm, and never
// longer than MOST_S; what was not reached is `not_tried` and the person is told.

import type { PageFinding } from "../../../../lib/contract";
import { Findings, heard, LATE, LOOKS, put, type LookName, type Seen } from "./look";
import { openRoom, roomOf, type Eye, type Room } from "./room";

/** What a page of usual size needs. */
export const USE_S = 45;
/** A page with more to try gets the time for it, up to here. It ends as soon as everything was tried. */
export const MOST_S = 240;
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
  double: "One press adds the same record twice",
  dead: "A press does nothing and says nothing",
  focus: "After a press the keyboard has lost its place",
  cover: "What comes up over the page cannot be put away",
  typing: "What was typed is lost when something else is pressed",
  dragging: "What can be dragged is not moved by hand or not by keyboard",
  idle: "Left alone, the page writes or sends by itself",
  walk: "Using the page breaks it",
} as const;
type UseName = keyof typeof USES;

interface Control { sort: string; n: number; name: string; typed: boolean; row: boolean; digits: boolean; of?: string; tag: string; drag: boolean }
interface Moved { changed: string[]; made: string[]; gone: string[] }
interface Pressed { missing?: true; failed?: string; first: Moved; says: string; others?: string[]; lost?: boolean; still?: boolean; double?: string[]; look?: Seen; open?: boolean; back?: boolean; stays?: string[] }
interface Typed { missing?: true; failed?: string; did: Moved; zeros: string[]; silent: boolean; gone: string[]; says: string }
interface Covered { missing?: true; failed?: string; none?: true; says: string; escape: boolean; close: boolean }
interface Kept { missing?: true; failed?: string; gone?: true; none?: true; says: string; then: string; kept: boolean }
interface Dragged { missing?: true; failed?: string; says: string; hand: boolean; keys: boolean; pressed?: boolean; of?: string; sets?: string[] }
interface Way { on: Control; path: Control[] }

/** So many of what stands beside a field are pressed while it is half written. */
const BESIDE = 3;
/** What one press is asked about. */
const PRESS = ["walk", "several", "double", "dead", "focus", "cover"] as const;
const none = (m: Moved) => !m.changed.length && !m.made.length && !m.gone.length;

export async function tryOut(eye: Eye, seconds = USE_S, most = seconds === USE_S ? MOST_S : seconds): Promise<{ found: PageFinding[]; seconds: number }> {
  const found = new Findings<UseName>(USES);
  const from = performance.now(), over = () => performance.now() - from > most * 1000 || !!eye.signal?.aborted || found.fault(eye.until);
  const some = (all: Control[], known: Map<string, number>, path: Control[] = []): Way[] => all.flatMap((on) => {
    // on the rows of records the same control stands again and again; elsewhere its name tells it from the next
    const sort = on.row ? on.sort : `${on.sort} ${on.name.replace(/[\d.,:/]+/g, "")}`, n = known.get(sort) ?? 0;
    if (n >= OF_A_SORT) return [];
    known.set(sort, n + 1);
    return [{ on, path }];
  });

  let base: Seen | null = null; // the page before anything was pressed
  // what a press opens is a place of its own: its fields and presses are tried too, a level at a time
  const press: Way[] = [], type: Way[] = [], again: Way[] = [], half: Way[] = [], opens: Way[] = [];
  let wrote = false;
  const name = (w: Way) => [...w.path, w.on].map((c) => `"${c.name}"`).join(", then ");
  /** One hand, on a copy of the page of its own. */
  const aHand = () => {
    let room: Room | null = null, stood: readonly Control[] | null = null;
    /** Asks for a try; `stood` is where the page stands again when it says that all is as before. */
    const attempt = async <T,>(what: string, more: Record<string, unknown>, ms?: number) => {
      const at = stood;
      stood = null;
      const r = (await room?.ask<T & { clean?: boolean }>(what, more, ms)) ?? null;
      if (r?.clean && !room!.since().some((m) => m.type === "error")) stood = at;
      return r;
    };
    const fresh = async (path: readonly Control[] = []) => {
      if (room?.lives() && stood && stood.length === path.length && stood.every((c, i) => c === path[i])) return room;
      stood = null;
      room?.end();
      const now = await openRoom(eye, { trial: "today" }, ROOM);
      room = typeof now === "string" ? null : now;
      for (const on of path) await room?.ask("press", { on });
      stood = path;
      return now;
    };
    /** No answer, or none that says anything: these were not tried. One that hangs is a fault of the page. */
    const unsaid = (w: Way, names: readonly UseName[], why = LATE) => {
      if (room && !room.lives()) found.add("walk", "", [`${name(w)}: the page stopped answering`]);
      for (const n of names) found.partly(n, `${why}: ${name(w)}`);
    };
    /** Errors and writing by itself since the last try. */
    const cries = () => (room?.since() ?? []).flatMap((m) => (m.type === "error" ? [`error: ${m.words}`] : m.type === "unpressed" ? [`wrote ${m.of} after the press was over`] : []));
    const list = async () => (await room?.ask<{ controls?: Control[] }>("list"))?.controls ?? null;
    const pressed = async (w: Way) => {
      await fresh(w.path);
      const r = await attempt<Pressed>("press", { on: w.on });
      if (!r) return unsaid(w, [...PRESS, "second", "leaves"]);
      if (r.missing || r.failed) return unsaid(w, [...PRESS, "second", "leaves"], r.failed ? `The look broke off (${r.failed})` : "It was not found again on a fresh copy of the page");
      if (!none(r.first)) wrote = true;
      // where one press did nothing at all, a second one has nothing to come upon
      if (!none(r.first) || r.open) again.push(w);
      found.add("walk", "", cries().map((c) => `${name(w)}: ${c}`));
      if (!none(r.first)) found.add("several", "", [...(r.back ? [] : [`${name(w)}: records are not what they were`]), ...(r.back && !w.path.length && r.stays?.length ? [`${name(w)}: after Undo the page no longer says "${r.stays[0]}"`] : [])]);
      const seen = new Findings<LookName>(LOOKS);
      const stood = base;
      if (r.look && stood) {
        put(seen, "", { ...r.look, ...Object.fromEntries((["cut", "lying", "broken", "pale", "bad", "raw", "nameless", "keys", "veiled", "bare", "beside", "turned", "lists", "figures", "unmarked", "minus"] as const).map((k) => [k, r.look![k].filter((t) => !stood[k].includes(t))])), wide: r.look.wide > stood.wide + 1 ? r.look.wide : 0, small: [], marks: [] } as Seen, { ...room!, heard: [] });
        found.add("walk", "", seen.all().flatMap((f) => (f.ok === "no" ? [`${name(w)}: ${f.line}`] : [])));
        if (r.look.failed) unsaid(w, ["walk"], `The look broke off (${r.look.failed})`);
      }
      const since = room?.since() ?? [];
      found.add("double", "", (r.double ?? []).map((d) => `${name(w)}: ${d}`));
      found.add("focus", "", r.lost ? [name(w)] : []);
      found.add("dead", "", r.still && !since.some((m) => m.type === "propose" || m.type === "out" || m.type === "ask" || m.type === "error") ? [name(w)] : []);
      if (r.open && none(r.first)) {
        await fresh(w.path);
        const c = await attempt<Covered>("cover", { on: w.on }, 9000);
        if (!c || c.missing || c.failed) unsaid(w, ["cover"]);
        else if (!c.none) found.add("cover", "", [...(c.escape ? [] : [`${name(w)}: Escape does not close "${c.says}"`]), ...(c.close ? [] : [`${name(w)}: nothing in "${c.says}" closes it`])]);
      }
      for (const m of since) if (m.type === "propose" || m.type === "out" || m.type === "ask") await leaves(w, m);
      if (r.open && none(r.first) && w.path.length < DEEP - 1) opens.push(w);
    };
    const leaves = async (w: Way, m: ReturnType<Room["since"]>[number]) => {
      const says: string[] = [];
      if (m.type === "propose") {
        if (!m.words.trim()) says.push("the message is empty");
        if (!m.to.trim()) says.push("it does not say to whom");
        for (const who of (await room?.ask<{ who?: string[] }>("secret", { to: m.to }))?.who ?? []) says.push(`it goes to ${who}, who must not know`);
        says.push(...programs([m.what, m.to, m.words, ...m.checks].join("\n")));
      }
      if (m.type === "ask") says.push(...(m.words.trim() ? programs(m.words) : ["the question is empty"]));
      if (m.type === "out") {
        const l = m.leaving, text = l.as === "calendar" ? l.days.map((d) => d.title).join("\n") : l.as === "table" ? [l.head, ...l.rows].map((r) => r.join("\t")).join("\n") : l.body;
        if (!text.trim()) says.push("what is taken away is empty");
        says.push(...programs(text));
        if (l.list) {
          const c = await room?.ask<{ wrong?: string[] }>("carries", { list: l.list, text });
          if (c?.wrong) says.push(...c.wrong);
          else unsaid(w, ["leaves"]);
        }
      }
      found.add("leaves", "", says.map((s) => `${name(w)}: ${s}`));
    };

    const twice = async (w: Way) => {
      for (const again of AGAIN_MS) {
        if (over()) return;
        await fresh(w.path);
        const r = await attempt<Pressed>("press", { on: w.on, again });
        found.add("walk", "", cries().map((c) => `${name(w)} pressed twice: ${c}`));
        if (!r?.others) unsaid(w, ["second"]);
        else found.add("second", "", r.others.length ? [`${name(w)} pressed twice also changes ${r.others[0]}`] : []);
      }
    };
    const enter = async (w: Way) => {
      for (const words of ODD) {
        if (over()) return;
        if (w.on.digits && words) continue; // the browser lets no letter into it
        await fresh(w.path);
        const r = await attempt<Typed>("type", { on: w.on, words });
        if (!r || r.missing || r.failed) {
          unsaid(w, ["entries"]);
          continue;
        }
        const what = words ? `"${words}"` : "nothing";
        found.add("entries", "", [
          ...cries().map((c) => `${name(w)}, ${what} typed: ${c}`),
          ...r.zeros.slice(0, 1).map((z) => `${name(w)}, ${what} typed: a 0 is written (${z})`),
          ...r.gone.slice(0, 1).map(() => `${name(w)}, ${what} typed: a record is taken out`),
          ...(r.silent && words ? [`${name(w)}, ${what} typed: it is dropped without a word`] : []),
        ]);
      }
    };

    /** Half a word in the field, and a press on something else: first what stands beside it. Then all of it is given, once. */
    const keeps = async (w: Way) => {
      await fresh(w.path);
      const g = await attempt<{ missing?: true; failed?: string; says: string; double: string[] }>("gives", { on: w.on });
      if (!g || g.missing || g.failed) unsaid(w, ["double"]);
      else found.add("double", "", g.double.map((d) => `"${g.says}": ${d}`));
      for (let beside = 0; beside < BESIDE && !over(); beside++) {
        await fresh(w.path);
        const r = await attempt<Kept>("keeps", { on: w.on, beside });
        if (r?.none) break;
        if (!r || r.missing || r.failed) unsaid(w, ["typing"]);
        else if (!r.gone) found.add("typing", "", r.kept ? [] : [`${name(w)}, then "${r.then}"`]);
      }
      await fresh(w.path);
      const all_ = await list();
      if (!all_) return unsaid(w, ["typing"]);
      const others = all_.filter((c) => !c.typed && !c.drag && /^(BUTTON|A|SUMMARY)$/.test(c.tag) && c.name !== w.on.name);
      for (const other of [others[0], others.at(-1)].filter((o, i, all): o is Control => !!o && all.indexOf(o) === i)) {
        if (over()) return;
        await fresh(w.path);
        const r = await attempt<Kept>("keeps", { on: w.on, other });
        if (!r || r.missing || r.failed) unsaid(w, ["typing"]);
        else if (!r.gone) found.add("typing", "", r.kept ? [] : [`${name(w)}, then "${other.name}"`]);
      }
    };
    /** What was dragged can be chosen by a press as well: on its own row, or on what that row opens. */
    const chosen = async (sets: string[], of: string) => {
      const left = new Set(sets), known = new Set<string>();
      let ways: Way[] = [{ on: null as unknown as Control, path: [] }], tried = 0;
      for (let deep = 0; deep < 2 && ways.length && left.size; deep++) {
        const next: Way[] = [];
        for (const { path } of ways) {
          await fresh(path);
          for (const on of (await list())?.filter((c) => !c.typed && !c.drag && !known.has(`${c.sort} ${c.name} ${c.of}`) && (deep ? true : c.of === of)) ?? []) {
            known.add(`${on.sort} ${on.name} ${on.of}`);
            if (!left.size) return [];
            if (over() || tried++ > 16) return null;
            await fresh(path);
            const r = await attempt<{ missing?: true; failed?: string; sets: string[]; opens: boolean }>("writes", { on, of });
            if (!r || r.failed) return null;
            for (const s of r.sets ?? []) left.delete(s);
            if (r.opens) next.push({ on, path: [...path, on] });
          }
        }
        ways = next;
      }
      return [...left];
    };
    const ask = <T,>(what: string, more: Record<string, unknown> = {}, ms?: number) => (what === "drag" ? attempt<T>(what, more, ms) : (room?.ask<T>(what, more, ms) ?? Promise.resolve(null)));
    return { fresh, cries, list, ask, pressed, twice, enter, keeps, chosen, end: () => room?.end() };
  };
  const hands = Array.from({ length: HANDS }, aHand), first = hands[0]!;

  const alone = await openRoom(eye, { trial: "today" }, ROOM), idle = typeof alone === "string" ? null : alone;
  try {
    const up = await first.fresh(), all = typeof up === "string" ? null : await first.list();
    if (!all) {
      if (up === "hangs" || (typeof up !== "string" && !up.lives())) found.add("walk", "", ["it did not come up"]);
      for (const n of Object.keys(USES) as UseName[]) found.partly(n, LATE);
      return { found: found.all(), seconds: Math.round((performance.now() - from) / 100) / 10 };
    }
    const known = new Map<string, number>(), rest = some(all, known);
    base = await first.ask<Seen>("look");
    press.push(...rest.filter((w) => !w.on.typed && w.on.tag !== "SELECT"));
    type.push(...rest.filter((w) => w.on.typed));
    half.push(...type);
    // each has its share of the time, so that no page with a hundred presses keeps the rest from being tried
    const reach = async (all: Way[], act: "pressed" | "twice" | "enter" | "keeps", share: number) => {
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
    await reach(half, "keeps", 0.15);
    // 4. days later
    for (const later of LATER) {
      if (over()) break;
      const then = await openRoom(eye, { trial: "today", later }, ROOM), seen = new Findings<LookName>(LOOKS);
      if (typeof then === "string") {
        if (then === "hangs") found.add("later", `${later} days later`, ["it did not come up"]);
        else found.partly("later", `${LATE}: ${later} days later`);
        continue;
      }
      put(seen, "", await then.ask<Seen>("look"), then, ["small", "nameless", "keys", "kept_from", "typed_in"]);
      heard(seen, "", then);
      found.add("later", `${later} days later`, seen.all().flatMap((f) => (f.ok === "no" ? [f.line!] : [])));
      if (seen.all().some((f) => f.ok === "not_tried" && f.line)) found.partly("later", `${LATE}: ${later} days later`);
      then.end();
    }
    // 5. what is dragged
    if (!over()) {
      await first.fresh();
      const all = await first.list(), on = all?.find((c) => c.drag), r = on ? await first.ask<Dragged>("drag", { on }, 9000) : null;
      if (r && !r.missing && !r.failed) found.add("dragging", "", [...(r.hand ? [] : [`"${on!.name}" goes nowhere by hand`]), ...(r.keys || r.pressed ? [] : [`"${on!.name}" cannot be moved by keyboard`]), ...first.cries().map((c) => `"${on!.name}": ${c}`)]);
      if (r?.sets?.length && r.of && !r.keys) {
        const only = await first.chosen(r.sets, r.of);
        if (only) found.add("dragging", "", only.map((s) => `"${s}" is reached by dragging alone`));
        else found.partly("dragging", LATE);
      } else if (all && !on) found.add("dragging", "", []);
      else if (!r || r.missing || r.failed) found.partly("dragging", LATE);
    }
    // 6. the walk goes on into what the presses open, with whatever time is left
    while (!over() && (press.length || again.length || type.length || half.length || opens.length)) {
      await reach(press, "pressed", 1);
      await reach(again, "twice", 1);
      await reach(type, "enter", 1);
      await reach(half, "keeps", 1);
      for (const w of opens.splice(0)) {
        if (over()) {
          opens.push(w);
          break;
        }
        await first.fresh([...w.path, w.on]);
        const below = await first.list();
        if (!below) for (const n of PRESS) found.partly(n, `${LATE}: what ${name(w)} opens`);
        for (const next of some(below ?? [], known, [...w.path, w.on])) {
          (next.on.typed ? type : press).push(next);
          if (next.on.typed) half.push(next);
        }
      }
    }
    if (again.length) found.partly("second", `${again.length} controls were not pressed twice in time`);
    if (half.length) found.partly("typing", `${half.length} fields were not left half typed in time`);
    if (type.length) found.partly("entries", `${type.length} fields were not tried in time`);
    const waits = press.length + opens.length;
    if (waits) for (const n of ["walk", "several", "dead", "focus", "double", "cover"] as const) found.partly(n, `${waits} controls were not pressed in time`);
    if (!wrote && !over()) for (const n of ["several", "second"] as const) found.add(n, "", []);
    if (!over()) for (const n of ["entries", "leaves", "double", "dead", "focus", "cover", "typing"] as const) found.add(n, "", []);
    // the copy nobody touched must still answer; one that stopped is a fault wherever the presses were quicker than it. It is
    // asked when the time is over too: on a busy computer that is always so, and a page that stands still passed for untried
    if (idle && !eye.signal?.aborted && !idle.lives() && !(await idle.ask("list")) && !idle.lives()) found.add("walk", "", ["left alone, the page stopped answering"]);
    if (!idle) found.partly("idle", LATE);
    else found.add("idle", "", idle.heard.flatMap((m) => (m.type === "act" || m.type === "unpressed" || m.type === "ask" || m.type === "out" || m.type === "propose" ? [m.type === "unpressed" ? m.of : m.type] : [])));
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
