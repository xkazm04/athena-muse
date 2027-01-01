// The days, and the one of them that is open (ADR 0228). The address holds the day, and what was said on it.

import { useCallback, useEffect, useMemo } from "react";
import { useMain } from "../../../main/store";
import { useShownRoute } from "../../motion/passage";
import { dateFormat } from "../../locale/format";
import { dirOf, getLocale } from "../../locale/t";
import { useKeyHandler } from "../../shell/api";
import { addRef, openSheet, writeAsk } from "../../shell/state";
import { goTo, turnTo, useEscape, useHour } from "./kit";
import { type Day, dayAfter, dayKey, daysOf, noonOf } from "./model";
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
  turn: string | undefined;
  onDay: (key: string) => void;
}
export function useOpenDay(): OpenDay {
  const now = useHour();
  const today = dayKey(now);
  const days = useAllDays(now);
  const route = useShownRoute();
  const { id: asked, turn } = route.view === "athena" && route.in === "days" ? route : { id: undefined, turn: undefined };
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
  useEscape(() => goTo(turn && given ? { in: "days", id: given } : given ? { in: "days" } : {}));
  const onDay = useCallback((key: string) => turnTo({ in: "days", id: key }), []);
  useKeyHandler((e) => {
    const way = dirOf(getLocale()) === "rtl" ? -1 : 1;
    const by = { ArrowLeft: -way, ArrowRight: way }[e.key];
    if (!by || !given) return false;
    const key = dayAfter(given, e.shiftKey ? by * 7 : by);
    onDay(key > today ? today : key);
    return true;
  });
  return { days, now, today, given, turn, onDay };
}

/** What a day is called where it is sent to her: whole, with its year. */
export const dayRef = (key: string): string => dateFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(noonOf(key));

/** Puts the thing beside the question box, for the person to ask about it. */
export function askAbout(label: string): void {
  addRef({ label, el: null });
  writeAsk();
}
