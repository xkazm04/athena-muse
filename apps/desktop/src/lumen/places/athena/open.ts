// The days, and the one of them that is open (ADR 0228): what every way to show them begins with. The address holds the day
// and what was said on it, so each of the ways opens where the other one was.

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useMain } from "../../../main/store";
import { useShownRoute } from "../../motion/passage";
import { dateFormat } from "../../locale/format";
import { dirOf, getLocale } from "../../locale/t";
import { useKeyHandler } from "../../shell/api";
import { addRef, openSheet, writeAsk } from "../../shell/state";
import { goTo, turnTo, useEscape, useHour } from "./kit";
import { type Day, dayAfter, dayKey, daysOf, noonOf, opensOn } from "./model";
import { byPage, dayOfPage, useAthena } from "./store";

const IS_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every day there is something of, as far back as it was read. */
export function useAllDays(now: number): ReadonlyMap<string, Day> {
  const [pages, sums, facts, hours] = [useAthena((s) => s.pages.data), useAthena((s) => s.sums.data), useAthena((s) => s.facts.data), useAthena((s) => s.hours.data)];
  const today = dayKey(now);
  return useMemo(() => daysOf({ pages: pages?.rows ?? [], sums: sums?.rows ?? [], facts: facts?.rows ?? [] }, today, byPage(hours)), [pages, sums, facts, hours, today]);
}

export interface OpenDay {
  days: ReadonlyMap<string, Day>;
  now: number;
  today: string;
  /** The day in the address, null where there is none. */
  given: string | null;
  /** That one, or the one the page opens on; null until it is known. */
  day: string | null;
  turn: string | undefined;
  onDay: (key: string) => void;
}
/** `always`: a day is open whether the address names one or not. Up and down go by `rows` days. */
export function useOpenDay({ always = false, rows = 7 } = {}): OpenDay {
  const now = useHour();
  const today = dayKey(now);
  const days = useAllDays(now);
  const route = useShownRoute();
  const { id: asked, turn } = route.view === "athena" && route.in === "days" ? route : { id: undefined, turn: undefined };
  const ready = useAthena((s) => (s.pages.data || s.pages.problem) && (s.sums.data || s.sums.problem));
  const active = useMain((s) => s.active);
  const given = asked && IS_DAY.test(asked) ? (asked > today ? today : asked) : null;
  // an address of her book is led to its day once; what waits is signed where everything is signed
  useEffect(() => {
    if (!asked || IS_DAY.test(asked)) return;
    let live = true;
    if (asked === "waiting") openSheet();
    if (!/^p\d+$/.test(asked)) return turnTo({ in: "days" });
    dayOfPage(active, asked).then(
      (at) => live && turnTo(at ? { in: "days", id: at.day, turn: at.turn } : { in: "days" }),
      () => live && turnTo({ in: "days" }),
    );
    return () => void (live = false);
  }, [asked, active]);
  // the day it opens on does not change under the person's eyes, but for midnight
  const first = useRef<{ today: string; day: string } | null>(null);
  if (ready && first.current?.today !== today) first.current = { today, day: opensOn(days, today) };
  const day = given ?? (ready ? first.current!.day : null);
  useEscape(() => goTo(turn && day ? { in: "days", id: day } : given && !always ? { in: "days" } : {}));
  // where no day is open yet, a press on the one it would open on opens that too
  const open = always ? day : given;
  const at = useRef({ open, turn });
  at.current = { open, turn };
  const onDay = useCallback((key: string) => {
    if (key !== at.current.open || at.current.turn) turnTo({ in: "days", id: key });
  }, []);
  useKeyHandler((e) => {
    const way = dirOf(getLocale()) === "rtl" ? -1 : 1;
    const by = { ArrowLeft: -way, ArrowRight: way, ArrowUp: -rows, ArrowDown: rows }[e.key];
    if (!by || !open || (Math.abs(by) === rows && !rows)) return false;
    const key = dayAfter(open, e.shiftKey ? by * 7 : by);
    onDay(key > today ? today : key);
    return true;
  });
  return { days, now, today, given, day, turn, onDay };
}

/** What a day is called where it is sent to her: whole, with its year. */
export const dayRef = (key: string): string => dateFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(noonOf(key));

/** Puts the thing beside the question box, for the person to ask about it. */
export function askAbout(label: string): void {
  addRef({ label, el: null });
  writeAsk();
}
