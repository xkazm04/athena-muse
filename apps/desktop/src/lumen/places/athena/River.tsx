// Her days (ADR NEXT-sp): one line runs through them, today at its end. What she did rises above it and a day she wrote about
// is a light on it. Under an open day it is a quiet strip that leads to any other one; drawn wide it is the overview of the
// weeks, each day in her own sentence over the line and what she learned of the person under it. The wheel, a hand or the
// arrows go along it.

import { type CSSProperties, memo, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MemoryRow, SpaceSummary } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { frameOf } from "../../home/poses";
import { andList, dateFormat } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { useKeyHandler } from "../../shell/api";
import { SaidRows, Find, useRows, useTyped } from "./facts";
import { usePlaces, useSize, useSteps, Waiting } from "./kit";
import { beginningOf, crestOf, type Day, dayAfter, daysBetween, emptyDay, type Laid, layRows, noonOf } from "./model";
import { readBackTo, useAthena } from "./store";
import { dayName, dayTitle, stretch } from "./words";

/** So many days are in the window at once. */
const SPAN = 56;
/** The line goes on past today, as far as the words of today need. */
const AHEAD = { wide: 250, low: 60 };
/** The width of her sentence of a day, and the height of its three lines; the height of two lines of a fact. */
const WIDE = 236;
const HIGH = 66;
const FACT_HIGH = 46;
/** The strip under an open day, and what of it is under the line. */
export const LOW = 96;
const LOW_FOOT = 36;
/** The room over the wide river for its own line of words, and under it for the names of its marks. */
const OVER = 96;
const MARKS_HIGH = 30;
/** Half of the widest name of a day under the line. */
const NAME_PX = 40;
/** The rows of her sentences over the crest. */
const TOLD = 2;
/** What is drawn beyond the window on either side, in days; and so many days are gone along before it is drawn anew. */
const BEYOND = 20;
const CHUNK = 10;
/** A hand that moved so far, in px, is going along, and does not press. */
const DRAGS = 5;
/** The way to another day takes so long. */
const GOES_MS = 460;

/** The heights of it, in px from its own top. */
interface Bed {
  edge: number;
  px: number;
  /** Where today stands, from the edge the line ends at. */
  end: number;
  top: number;
  height: number;
  line: number;
  crest: number;
  learned: number;
  /** Rows of what was learned; none on the strip. */
  rows: number;
  told: number;
  /** Words beside a day, as wide and as high at the letters there are; and half the name of a day. */
  wide: number;
  high: number;
  factHigh: number;
  name: number;
}
function bedFor(w: number, h: number, letters: number, whole: boolean): Bed {
  const { bar, dock } = frameOf(h);
  const edge = Math.max(28, w * 0.05);
  const ahead = (whole ? AHEAD.wide : AHEAD.low) * letters;
  const [high, factHigh] = [HIGH * letters, FACT_HIGH * letters];
  const top = whole ? bar + OVER * letters : h - dock - LOW * letters;
  const height = whole ? h - dock - MARKS_HIGH * letters - top : LOW * letters;
  const line = Math.round(whole ? height * 0.6 : height - LOW_FOOT * letters);
  const learned = line + 38;
  const told = whole ? TOLD : 0;
  return { edge, px: (w - 2 * edge - ahead) / SPAN, end: edge + ahead, top, height, line, crest: whole ? line - TOLD * high - 14 : line - 6, learned, rows: whole ? Math.max(1, Math.floor((height - learned) / factHigh)) : 0, told, wide: WIDE * letters, high, factHigh, name: NAME_PX * letters };
}

interface RiverProps {
  days: ReadonlyMap<string, Day>;
  today: string;
  now: number;
  /** The day that is open over the strip, or was before the weeks were. */
  open: string;
  whole: boolean;
  onDay: (key: string) => void;
}
export function River({ days, today, now, open, whole, onDay }: RiverProps) {
  const { w, h, letters } = useSize();
  const mirror = useLocale() === "ar";
  const [pages, sums, facts] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts)];
  const bed = useMemo(() => bedFor(w, h, letters, whole), [w, h, letters, whole]);
  const back = Math.max(0, daysBetween(open, today));
  const oldest = useMemo(() => [...days.keys()].reduce((a, b) => (a < b ? a : b), today), [days, today]);
  // where more was not read yet the way goes on, and it is read while one goes
  const last = Math.max(0, back - SPAN + 4, daysBetween(oldest, today) + (sums.data?.more || pages.data?.more ? SPAN : 4) - SPAN);
  const { ago, field, go, drag, wheel } = useAlong(bed.px, last, mirror, Math.max(0, back - SPAN + SPAN / 4));
  const from = dayAfter(today, 1 - SPAN - ago);
  const to = dayAfter(today, -ago);
  useEffect(() => void readBackTo(from), [from, pages, sums, facts]);

  /** The day the arrows stand on. */
  const [at, setAt] = useState(open);
  const show = useCallback(
    (key: string) => {
      const far = daysBetween(key, today);
      if (far < ago) go(far);
      else if (far > ago + SPAN - 1) go(far - SPAN + 1 + SPAN / 8);
    },
    [today, ago, go],
  );
  useEffect(() => {
    setAt(open);
    show(open);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- only another day moves it, not what is gone along
  const step = (by: number) => {
    // gone along meanwhile, the arrows begin with what is in the window
    const key = at >= from && at <= to ? dayAfter(at, by) : to;
    if (key > today || daysBetween(key, today) > last + SPAN - 1) return;
    setAt(key);
    show(key);
  };
  const focus = useRef(false);
  useKeyHandler((e) => {
    const arrow = e.key === "ArrowLeft" || e.key === "ArrowRight";
    const by = ((e.key === "ArrowRight") !== mirror ? 1 : -1) * (e.shiftKey ? 7 : 1);
    if (!whole) {
      if (!arrow) return false;
      const key = dayAfter(open, by);
      onDay(key > today ? today : key);
      return true;
    }
    if (arrow) step(by);
    else if (e.key === "Home") go(last);
    else if (e.key === "End") {
      setAt(today);
      go(0);
    } else return false;
    focus.current = true;
    return true;
  });
  const turn = useSteps((by) => {
    const key = dayAfter(open, by);
    if (key <= today) onDay(key);
  });
  // the weeks are opened with the keyboard on the day that was open
  useLayoutEffect(() => void (focus.current = whole), [whole]);
  useLayoutEffect(() => {
    const day = focus.current && field.current?.querySelector<HTMLElement>(`.lm-ath-col[data-day="${at}"]`);
    if (!day) return; // it is drawn once the window is there
    focus.current = false;
    day.focus({ preventScroll: true });
  }, [at, ago, field, whole]);
  // words whose day has left the window go with it, rather than be cut
  useLayoutEffect(() => {
    field.current?.querySelectorAll<HTMLElement>("[data-back]").forEach((p) => p.toggleAttribute("data-out", Number(p.dataset.back) > ago + SPAN - 1));
  });
  /** The day that is said: the one that is pointed at, or the one the keyboard is on, whichever came last. */
  const [over, setOver] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const said = over ?? held;
  const dayOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>(".lm-ath-col")?.dataset.day ?? null;
  const seen = useMemo(() => (whole ? MARKS.filter((m) => [...days.values()].some((d) => d.key >= from && d.key <= to && marksOf(d).includes(m))) : []), [whole, days, from, to]);
  const style = { insetBlockStart: bed.top, blockSize: bed.height, "--lm-bk-edge": `${bed.edge}px`, "--lm-bk-line": `${bed.line}px` } as CSSProperties;
  return (
    <>
      <div className="lm-ath-field" data-whole={whole || undefined} data-said={said ? "" : undefined} style={style} onWheel={whole ? wheel : turn} onPointerOver={(e) => setOver(dayOf(e))} onPointerLeave={() => setOver(null)} onFocus={(e) => e.target.matches(":focus-visible") && (setHeld(dayOf(e)), setOver(null))} onBlur={() => setHeld(null)} {...drag}>
        <i className="lm-ath-river" aria-hidden="true" />
        <div ref={field} className="lm-ath-days" role="group" aria-label={t("athena.days")}>
          <World days={days} today={today} now={now} bed={bed} chunk={Math.round(ago / CHUNK) * CHUNK} at={at} open={whole ? "" : open} mirror={mirror} onDay={onDay} />
          {said ? <Said day={days.get(said) ?? emptyDay(said)} now={now} back={daysBetween(said, today)} ago={ago} bed={bed} w={w} marks={!whole} /> : null}
        </div>
      </div>
      {whole ? <Head from={from} to={to} now={now} edge={bed.edge} onToday={ago > 0 ? () => (setAt(today), go(0)) : null} /> : null}
      {seen.length ? (
        <p className="lm-ath-marks" aria-hidden="true" style={{ insetInline: bed.edge }}>
          <Marks all={seen} />
        </p>
      ) : null}
    </>
  );
}

/** Over the weeks: which they are, and what was said on any day found by its words. */
function Head({ from, to, now, edge, onToday }: { from: string; to: string; now: number; edge: number; onToday: (() => void) | null }) {
  const [typed, words, setTyped] = useTyped();
  const found = useRows("", "episode", words, { on: words !== "", everywhere: true, step: 12 });
  return (
    <div className="lm-ath-over" style={{ insetInline: edge }}>
      <p>
        <span>{stretch(from, to, now)}</span>
        {onToday ? (
          <button type="button" className="lm-ath-do" onClick={onToday}>
            {t("athena.days.today")}
          </button>
        ) : null}
      </p>
      <Find value={typed} onChange={setTyped} label={t("athena.talk.find")} />
      {words ? (
        <div className="lm-ath-hits lm-ath-scroll">
          <Waiting part={found} again={found.again} />
          {found.data && !found.data.rows.length ? <p className="lm-ath-quiet" role="status">{t("athena.talk.find.none")}</p> : null}
          <SaidRows rows={found.data?.rows ?? []} />
        </div>
      ) : null}
    </div>
  );
}

// ---------- going along it ----------

/** How far back the end of the window is, in days: the wheel, a hand and the keys move it, and what is drawn follows
 *  without being drawn again; `ago` is where it is in whole days. */
function useAlong(px: number, last: number, mirror: boolean, start: number) {
  const field = useRef<HTMLDivElement>(null);
  const place = useRef(start);
  const frame = useRef(0);
  const [ago, setAgo] = useState(start);
  const way = mirror ? -1 : 1;
  const put = useCallback(
    (to: number) => {
      place.current = Math.max(0, Math.min(last, to));
      field.current?.style.setProperty("transform", `translateX(${(way * place.current * px).toFixed(1)}px)`);
      setAgo(Math.round(place.current));
    },
    [last, px, way],
  );
  useLayoutEffect(() => put(place.current), [put]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const go = useCallback(
    (to: number) => {
      cancelAnimationFrame(frame.current);
      if (motionStilled()) return put(to);
      const [start, from] = [performance.now(), place.current];
      const walk = (at: number) => {
        const p = Math.min(1, Math.max(0, (at - start) / GOES_MS));
        put(from + (to - from) * (1 - (1 - p) ** 3));
        if (p < 1) frame.current = requestAnimationFrame(walk);
      };
      frame.current = requestAnimationFrame(walk);
    },
    [put],
  );
  const wheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) return;
    cancelAnimationFrame(frame.current);
    // to the side the line follows the hand, up and down the past is up
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -way * e.deltaX : -e.deltaY;
    put(place.current + (e.deltaMode ? by * 34 : by) / px);
  };
  const hand = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button === 0) hand.current = { x: e.clientX, from: place.current, moved: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = hand.current;
      if (!d) return;
      const by = e.clientX - d.x;
      if (!d.moved && Math.abs(by) < DRAGS) return;
      if (!d.moved) {
        d.moved = true;
        cancelAnimationFrame(frame.current);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      put(d.from + (way * by) / px);
    },
    onPointerUp: () => void setTimeout(() => (hand.current = null)),
    onPointerCancel: () => void (hand.current = null),
    onClickCapture: (e: React.MouseEvent) => {
      if (hand.current?.moved) e.stopPropagation();
    },
  };
  return { ago, field, go, drag, wheel };
}

// ---------- the river itself ----------

interface WorldProps {
  days: ReadonlyMap<string, Day>;
  today: string;
  now: number;
  bed: Bed;
  chunk: number;
  at: string;
  open: string;
  mirror: boolean;
  onDay: (key: string) => void;
}
const World = memo(function World({ days, today, now, bed, chunk, at, open, mirror, onDay }: WorldProps) {
  const spaces = usePlaces();
  const { px, end, line, wide: beside, high: tall, factHigh } = bed;
  // a place in it: px from the end where today is, towards the past
  const back = useCallback((key: string) => daysBetween(key, today) * px, [today, px]);
  const { told, learned, dots } = useMemo(() => layAll(days, back, bed), [days, back, bed]);
  const [first, final] = [chunk - BEYOND, chunk + SPAN + BEYOND];
  const seen = <T,>(all: readonly Laid<T>[]) => all.filter(({ at }) => at / px >= -final && at / px <= -first + 12);
  const keys = Array.from({ length: final - Math.max(0, first) + 1 }, (_, i) => dayAfter(today, -(Math.max(0, first) + i)));
  const most = useMemo(() => Math.max(1, ...[...days.values()].map((d) => d.did)), [days]);
  const style = (key: string) => ({ insetInlineEnd: end + back(key) }) as CSSProperties;
  const words = (at: number): CSSProperties => ({ insetInlineEnd: end - at - beside, inlineSize: beside });
  const month = dateFormat({ month: "long" });
  const wide = (final - Math.max(0, first)) * px;
  // each day with a little of its neighbours, or the crest would be a row of blocks
  const n = (k: string) => days.get(k)?.did ?? 0;
  const high = keys.map((k) => (n(dayAfter(k, 1)) + 2 * n(k) + n(dayAfter(k, -1))) / 4 / most);
  // the newest is at the end of the row, whichever way it is read
  const x = (i: number) => (mirror ? i * px : wide - i * px);
  const crest = crestOf(high, x, (v) => bed.crest - Math.sqrt(v) * bed.crest * 0.8);
  const toldTop = (row: number) => (bed.told - 1 - row) * tall;
  return (
    <>
      <svg className="lm-ath-crest" viewBox={`0 0 ${wide} ${bed.crest}`} style={{ insetInlineEnd: end + Math.max(0, first) * px, inlineSize: wide, blockSize: bed.crest, insetBlockStart: line - bed.crest }} aria-hidden="true">
        <path d={`${crest}V${bed.crest}H${x(0)}Z`} />
      </svg>
      {seen(told).map(({ of, at, row }) => (
        <p key={of.key} className="lm-ath-told" data-back={-at / px} style={{ ...words(at), insetBlockStart: toldTop(row), "--lm-bk-stem": `${line - toldTop(row)}px` } as CSSProperties}>
          <span dir="auto">{of.words}</span>
        </p>
      ))}
      {seen(learned).map(({ of, at, row }) => (
        <p key={of.id} className="lm-ath-lies" data-back={-at / px} style={{ ...words(at), insetBlockStart: bed.learned + row * factHigh, "--lm-bk-stem": `${bed.learned - line + row * factHigh}px` } as CSSProperties}>
          <span dir="auto">{of.line}</span>
        </p>
      ))}
      {dots.filter(({ at }) => at / px >= -final && at / px <= -first).map(({ of, at }) => (
        <i key={of.id} className="lm-ath-mark" data-mark="learned" style={{ insetInlineEnd: end - at }} />
      ))}
      {keys.map((key) => {
        const day = days.get(key);
        const marks = day ? marksOf(day).filter((m) => m !== "page" && m !== "learned") : [];
        const starts = new Date(noonOf(key)).getDate() === 1;
        // the open day keeps its name where today's or a month's would lie over it, and today keeps it before a month's
        const over = [open, today].filter((other) => other && other !== key);
        const free = over.every((other) => Math.abs(back(other) - back(key)) > 2 * bed.name);
        const named = key === open || (key === today && !open) || (free && (starts || key === today));
        return (
          <button key={key} type="button" className="lm-ath-col" data-day={key} data-page={day?.page ? "" : undefined} data-open={key === open || undefined} aria-current={key === open ? "date" : undefined} tabIndex={key === (open || at) ? 0 : -1} style={{ ...style(key), inlineSize: px, marginInlineEnd: -px / 2 }} aria-label={nameOf(key, day, now, spaces)} onClick={() => onDay(key)}>
            <span className="lm-ath-stack" aria-hidden="true">
              {marks.map((mark, n) => (
                <i key={mark} className="lm-ath-mark" data-mark={mark} style={{ insetBlockEnd: 12 + n * 14 }} />
              ))}
            </span>
            <i className="lm-ath-light" aria-hidden="true" />
            <span className="lm-ath-date" data-back={(back(key) + bed.name - bed.edge) / px} data-always={named || undefined} aria-hidden="true">
              {key === open || key === today || !starts ? dayName(key, now) : month.format(noonOf(key))}
            </span>
          </button>
        );
      })}
    </>
  );
});

/** What stands beside the shape of a day, in the order it is named. */
const MARKS = ["waiting", "unknown", "failed", "page", "learned"] as const;
type Mark = (typeof MARKS)[number];
const marksOf = (d: Day): Mark[] => MARKS.filter((m) => (m === "page" ? d.page : m === "learned" ? d.learned.length : d[m]));

/** The projects of a day, as many as are read at a glance. */
const NAMED = 3;
function projectsOf(day: Day, spaces: readonly SpaceSummary[]): string {
  const names = day.spaces.flatMap((id) => spaces.find((s) => s.id === id)?.name ?? []);
  if (!names.length) return "";
  return names.length > NAMED ? t("athena.days.projects.more", { names: andList(names.slice(0, NAMED - 1)), n: names.length - NAMED + 1 }) : andList(names);
}

/** What a day holds, for who hears it. */
function nameOf(key: string, day: Day | undefined, now: number, spaces: readonly SpaceSummary[]): string {
  return [dayTitle(key, now), ...(day ? [projectsOf(day, spaces), ...marksOf(day).map((m) => t(`athena.mark.${m}`))] : [])].filter(Boolean).join(". ");
}

/** Each mark as it is drawn, and what it says. */
const Marks = ({ all }: { all: readonly Mark[] }) =>
  all.map((m) => (
    <span key={m}>
      <i className="lm-ath-mark" data-mark={m} />
      {t(`athena.mark.${m}`)}
    </span>
  ));

/** Under the day that is pointed at: its name, where she did something, and its marks in words (`marks`), but for the
 *  weeks, which name them all below. It leans to the side that
 *  has room, so that it never leaves the window. */
function Said({ day, now, back, ago, bed, w, marks }: { day: Day; now: number; back: number; ago: number; bed: Bed; w: number; marks: boolean }) {
  const spaces = usePlaces();
  const room = w - 2 * bed.edge;
  const along = Math.max(0, Math.min(room, bed.end - bed.edge + (back - ago) * bed.px));
  const projects = projectsOf(day, spaces);
  return (
    <p className="lm-ath-over-day" aria-hidden="true" style={{ insetInlineEnd: bed.edge + along + ago * bed.px, maxInlineSize: room, "--lm-bk-lean": `${(along / room) * 100}%` } as CSSProperties}>
      <b>{dayName(day.key, now)}</b>
      {projects ? <span>{projects}</span> : null}
      {marks ? <Marks all={marksOf(day)} /> : null}
    </p>
  );
}

/** What has words beside its day: her sentence of it over the line, the newest first; what she learned under it. `at` counts
 *  backwards from today, so both read on towards it. */
function layAll(days: ReadonlyMap<string, Day>, back: (key: string) => number, { rows, told: over, wide }: Bed) {
  if (!over) return { told: [], learned: [], dots: [] };
  const all = [...days.values()].sort((a, b) => b.key.localeCompare(a.key));
  const told = layRows(all.flatMap((d) => (d.page ? [{ of: { key: d.key, words: beginningOf(d.page.page) }, at: -back(d.key), wide }] : [])), over).laid;
  const { laid, left } = layRows(all.flatMap((d) => d.learned.map((of: MemoryRow) => ({ of, at: -back(d.key), wide }))), rows);
  return { told, learned: laid, dots: left };
}
