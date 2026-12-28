// Putting thoughts on the map as fast as they come: the one being written, and those already put down that are still
// on their way to the daemon, which takes one change at a time. Each stands in its place from the first letter on,
// and stays there under its own name when the daemon gives it an id.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lab, LabAreaAdd, LabChange, LabRound } from "../../../lib/contract";
import { addArea, addPoint, renameArea, reword as newWords, said } from "./hand";
import { SAY } from "./map.words";
import { AREA_NAME, bare, taken, type Seat } from "./mapHand";
import type { Ends } from "./mapPen";
import { LOOSE, type Mine } from "./mapScene";

export type Send = (make: () => LabChange[]) => Promise<LabRound | null>;

/** Changes made by hand, one after the other. Each is made up when its turn comes, so that it can name what the one
 *  before it brought. */
export function useSends(waits: boolean, onChange: (changes: LabChange[]) => Promise<LabRound | null>): Send {
  const queue = useRef<{ make: () => LabChange[]; done: (round: LabRound | null) => void }[]>([]);
  const busy = useRef(false);
  const now = useRef({ waits, onChange });
  now.current = { waits, onChange };
  const run = useCallback(async () => {
    if (busy.current || now.current.waits) return;
    const next = queue.current.shift();
    if (!next) return;
    busy.current = true;
    const changes = next.make();
    const round = changes.length ? await now.current.onChange(changes).catch(() => null) : null;
    busy.current = false;
    next.done(round);
    // the stage says with its next picture whether it still waits: whichever comes first goes on
    setTimeout(() => void run());
  }, []);
  useEffect(() => void run(), [waits, run]);
  return useCallback(
    (make) =>
      new Promise((done) => {
        queue.current.push({ make, done });
        void run();
      }),
    [run],
  );
}

export interface Pen {
  /** Its id on the map. */
  id: string;
  value: string;
  /** Where the new one will stand; null for a new area, and for what is reworded. */
  seat: Seat | null;
  /** What is reworded, and what it was called. */
  of: string | null;
  was: string;
  /** Of a decision whose text says more than its name: that text, as it is written now and as it was. */
  more?: string;
  wasMore?: string;
}

interface Sent {
  id: string;
  seat: Seat | null;
  name: string;
  text?: string;
  /** What it was to reword, and what that is called. */
  of?: string;
  was?: string;
  more?: string;
  wasMore?: string;
}

export interface Writing {
  pen: Pen | null;
  /** The thought being written and those on their way, each in its place. */
  mine: readonly Mine[];
  /** The same, the one being written by the name it will stand there with. The same list for as long as that is. */
  brief: readonly Mine[];
  /** By the id the daemon gave: the one it was written under. */
  alias: ReadonlyMap<string, string>;
  trouble: string | null;
  /** Begins a new one; `first`: the letter that began it. Without a seat it is a new area. */
  begin: (seat: Seat | null, first?: string) => void;
  /** `words`: what the field starts with; `more`: what it says beyond its name, which gets a field of its own. */
  reword: (id: string, words: string, more?: string) => void;
  type: (value: string) => void;
  /** The same for what it says beyond its name. */
  typeMore: (value: string) => void;
  /** Puts it down. Answers what the person is on now, when they stopped writing. `of`: the pen that says so; an older
   *  one is not heard. */
  done: (how: Ends, of?: string) => string | null;
  leave: () => string | null;
  /** Puts down several at once, each a thought of its own, and goes on writing in the same place. */
  pour: (lines: readonly string[]) => void;
}

/** The name of what is being written once it is put down. A long sentence needs all of its lines only while somebody is at
 *  it: the calm map is laid out for this, so that what stepped aside for the rest comes back by itself. */
export const nameFor = (words: string, area: boolean): string => said(words, area ? AREA_NAME : undefined).name;

/** Words with a name that is free. Two long sentences may begin alike: the second one's name is cut elsewhere. */
export function freely(words: string, most: number | undefined, isTaken: (name: string) => boolean): ReturnType<typeof said> {
  const one = said(words, most);
  if (!one.text || !isTaken(one.name)) return one;
  for (let n = one.name.length - 1; n > 8; n--) {
    const next = said(words, n);
    if (!isTaken(next.name)) return next;
  }
  return one;
}

const alike = (a: readonly Mine[], b: readonly Mine[]): boolean => a.length === b.length && a.every((m, i) => (Object.keys(m) as (keyof Mine)[]).every((k) => m[k] === b[i]![k]));

export function useWriting(lab: Lab, send: Send): Writing {
  const [pen, setPenTo] = useState<Pen | null>(null);
  const [sent, setSent] = useState<readonly Sent[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const n = useRef(0);
  // the pen as it is now, for what comes between two pictures
  const at = useRef(pen);
  const setPen = useCallback((to: Pen | null) => {
    at.current = to;
    setPenTo(to);
    setTrouble(null);
  }, []);
  const now = useRef({ lab, sent });
  now.current = { lab, sent };
  /** The daemon's ids of what was written here, for as long as the map is open. */
  const ids = useRef(new Map<string, string>());
  /** What was not taken while the person wrote on: it comes back when they are done. */
  const back = useRef<Sent[]>([]);
  const real = useCallback((id: string) => ids.current.get(id) ?? id, []);
  /** The area it goes to: one that went while somebody wrote leaves the thought without a place, and not without words. */
  const homeOf = useCallback((seat: Seat): string => {
    const area = real(seat.area);
    return area.startsWith("mine:") || now.current.lab.areas.some((a) => a.id === area) ? area : real(LOOSE);
  }, [real]);
  const upOf = useCallback((seat: Seat): string | null => {
    const up = seat.up && real(seat.up);
    return up && (up.startsWith("mine:") || now.current.lab.points.some((p) => p.id === up)) ? up : null;
  }, [real]);

  const alias = useMemo(() => {
    const loose = lab.areas.find((a) => bare(a.name) === bare(SAY.loose));
    if (loose) ids.current.set(LOOSE, loose.id);
    else ids.current.delete(LOOSE);
    for (const s of sent) {
      if (ids.current.has(s.id)) continue;
      const there = s.seat ? lab.points.find((p) => p.area === real(s.seat!.area) && bare(p.name) === bare(s.name)) : lab.areas.find((a) => bare(a.name) === bare(s.name));
      if (there) ids.current.set(s.id, there.id);
    }
    return new Map([...ids.current].map(([mine, theirs]) => [theirs, mine]));
  }, [lab, sent, real]);

  const again = useCallback(() => {
    const one = back.current.shift();
    if (!one) return null;
    const id = one.of ?? `mine:${++n.current}`;
    setPen({ id, value: one.text ?? one.name, seat: one.seat, of: one.of ?? null, was: one.was ?? "", ...(one.more === undefined ? {} : { more: one.more, wasMore: one.wasMore }) });
    return id;
  }, [setPen]);
  const put = useCallback(
    (one: Sent) => {
      setSent((s) => [...s, one]);
      void send(() => {
        const { seat, name, text } = one;
        if (!seat) return [{ ...addArea(name), ...(text ? { about: text } : {}) } as LabAreaAdd];
        const [area, up] = [homeOf(seat), upOf(seat)];
        if (area === LOOSE) {
          // the first of them brings its area with it
          const open = addArea(SAY.loose);
          return [open, ...addPoint((open as LabAreaAdd).id, name, text ? { text } : {})];
        }
        return addPoint(area, name, { ...(text ? { text } : {}), ...(seat.group && area === real(seat.area) ? { group: seat.group } : {}), on: up ? [up] : [] });
      }).then((round) => {
        const made = round?.changed.filter((c) => c.what === "new") ?? [];
        if (made.length === 1) ids.current.set(one.id, made[0]!.id);
        setSent((s) => s.filter((x) => x.id !== one.id));
        // it was not taken, and the stage says why: the words are not lost
        if (!round) {
          back.current.push(one);
          if (!at.current) again();
        }
      });
    },
    [send, real, homeOf, upOf, again],
  );

  const begin = useCallback((seat: Seat | null, first = "") => setPen({ id: `mine:${++n.current}`, value: first, seat, of: null, was: "" }), [setPen]);
  const reword = useCallback((id: string, words: string, more?: string) => setPen({ id, value: words, seat: null, of: id, was: words, ...(more === undefined ? {} : { more, wasMore: more }) }), [setPen]);
  const type = useCallback((value: string) => at.current && setPen({ ...at.current, value }), [setPen]);
  const typeMore = useCallback((more: string) => at.current && setPen({ ...at.current, more }), [setPen]);
  const leave = useCallback(() => {
    const p = at.current;
    setPen(null);
    return again() ?? p?.of ?? p?.seat?.up ?? p?.seat?.area ?? null;
  }, [setPen, again]);
  const done = useCallback(
    (how: Ends, of?: string): string | null => {
      const p = at.current;
      if (!p || (of && p.id !== of)) return null;
      const words = p.value.replace(/\s+/g, " ").trim();
      if (!words || (words === p.was && p.more === p.wasMore)) return leave();
      const { lab: here, sent: out } = now.current;
      const area = p.of ? here.areas.some((a) => a.id === p.of) : p.seat === null;
      const other = area ? here.areas : here.points;
      const isTaken = (name: string) => taken(other, name, p.of ?? undefined) || out.some((s) => bare(s.name) === bare(name));
      const there = !area && here.points.some((x) => x.id !== p.of && x.text === words);
      const { name, text } = there ? said(words) : freely(words, area ? AREA_NAME : undefined, isTaken);
      if (isTaken(name)) {
        setTrouble(SAY.there(name));
        return p.id;
      }
      if (p.of) {
        const id = p.of;
        const old = here.points.find((x) => x.id === id);
        const was = here.areas.find((x) => x.id === id);
        // what is said about an area goes with its name where it only repeated that
        const change = was ? ({ ...renameArea(id, name), ...(text || was.about === was.name ? { about: text ?? name } : {}) } as LabChange) : old ? newWords(old, words, p.more) : null;
        if (!change) return leave();
        void send(() => [change]).then((round) => {
          if (round) return;
          back.current.push({ id, seat: null, name, ...(text ? { text } : {}), of: id, was: p.was, ...(p.more === undefined ? {} : { more: p.more, wasMore: p.wasMore }) });
          if (!at.current) again();
        });
        setPen(null);
        return again() ?? id;
      }
      put({ id: p.id, seat: p.seat, name, ...(text ? { text } : {}) });
      if (how === "end") {
        setPen(null);
        return again() ?? p.id;
      }
      // the next one beside it, or one that rests on it; after a new area, a first decision in it
      begin(p.seat === null ? (how === "under" ? { area: p.id, up: null, group: null } : null) : how === "under" ? { area: p.seat.area, up: p.id, group: null } : p.seat);
      return null;
    },
    [begin, leave, send, put, setPen, again],
  );

  const pour = useCallback(
    (lines: readonly string[]) => {
      const p = at.current;
      if (!p?.seat) return;
      const met = new Set([...now.current.lab.points, ...now.current.sent].map((x) => bare(x.name)));
      for (const words of lines) {
        const { name, text } = freely(words, undefined, (x) => met.has(bare(x)));
        if (!name || met.has(bare(name))) continue;
        met.add(bare(name));
        put({ id: `mine:${++n.current}`, seat: p.seat, name, ...(text ? { text } : {}) });
      }
      setPen({ ...p, value: "" });
    },
    [put, setPen],
  );

  const mine = useMemo<readonly Mine[]>(() => {
    const there = new Set(alias.values());
    const own = (id: string, name: string, seat: Seat | null, state: Mine["state"]): Mine => ({ id, name, area: seat ? homeOf(seat) : "", up: seat && upOf(seat), group: seat?.group ?? null, state });
    return [...sent.filter((s) => !there.has(s.id)).map((s) => own(s.id, s.name, s.seat, "sent")), ...(pen && !pen.of ? [own(pen.id, pen.value, pen.seat, "typed")] : [])];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lab`: an area that went takes the seats in it along
  }, [lab, sent, pen, alias, homeOf, upOf]);
  const last = useRef<readonly Mine[]>([]);
  const brief = useMemo(() => {
    const names = mine.map((m) => (m.state === "typed" ? { ...m, name: nameFor(m.name, !m.area) } : m));
    return (last.current = alike(last.current, names) ? last.current : names);
  }, [mine]);

  return { pen, mine, brief, alias, trouble, begin, reword, type, typeMore, done, leave, pour };
}
