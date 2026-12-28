// River (ADR NEXT-sp): one line runs through her weeks, today at its end. What she did rises above it, day by day. What
// she learned of the person lies under it, and a day she wrote about is a light on it. What the two of them agreed on
// are stones on the bed: they stay, wherever one goes. The wheel, a hand or the arrows go along it; pressing a day comes
// near to it, and the same line is then the hours of that day.

import { type CSSProperties, memo, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AloneItem, MemoryRow } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import type { StageProps } from "../../shell/types";
import { useKeyHandler } from "../../shell/api";
import { writeAsk } from "../../shell/state";
import { useNow } from "../../home/now";
import { frameOf } from "../../home/poses";
import { hourWord } from "../../home/words";
import { clockOf, dateFormat, andList } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { Inside, NAME, type Theme, THEMES } from "./inside";
import { came, crestOf, type Day, dayAfter, dayKey, daysBetween, didOn, emptyDay, type Laid, learnedOn, layRows, type Learned, matters, noonOf, PAGE_HOURS, type PageHours, spanOf, wholeFrom } from "./model";
import { DidRow, Fact, isNew, PageDeeds, PageDoors, PageWords, SaidLine, Shape, Teach, useBookDays, useBookPlace, useEscape, useReturn, useSize, useVisit, Waiting } from "./parts";
import { byPage, earlierPages, readDidTo, useBook } from "./store";
import { dayName, dayTitle, stretch, whatOf } from "./words";

/** So many days are in the window at once. */
const SPAN = 56;
/** The line goes on past today, as far as the words of today need. */
const AHEAD = 200;
/** The width of a few words beside a day, and the height of their two lines. */
const WIDE = 196;
const HIGH = 46;
/** Half of the widest name of a day under the line. */
const NAME_PX = 40;
/** The rows of words over the crest. */
const TOLD = 2;
/** So many stones have their words; the rest is where they all are. */
const STONES = 4;
/** What is drawn beyond the window on either side, in days; and so many days are gone along before it is drawn anew. */
const BEYOND = 20;
const CHUNK = 10;
/** A hand that moved so far, in px, is going along, and does not press. */
const DRAGS = 5;
/** The way to another day takes so long. */
const GOES_MS = 460;

/** The heights of it all, in px of the window. */
interface Bed {
  edge: number;
  px: number;
  /** Where today stands, from the edge the line ends at. */
  end: number;
  line: number;
  crest: number;
  told: number;
  learned: number;
  rows: number;
  stones: number;
  /** Words beside a day, as wide and as high at the letters there are; and half the name of a day. */
  wide: number;
  high: number;
  name: number;
  /** The line that names the marks, over the stones. */
  marks: number;
}
function bedFor(w: number, h: number, letters: number): Bed {
  const [ahead, wide, high] = [AHEAD * letters, WIDE * letters, HIGH * letters];
  const { bar, dock } = frameOf(h);
  const [top, foot] = [bar + 104, h - dock];
  const stones = Math.max(82, h * 0.105);
  const room = foot - stones - top;
  const line = Math.round(top + room * 0.56);
  const edge = Math.max(28, w * 0.05);
  const learned = line + 38;
  const marks = 26 * letters;
  return { edge, px: (w - 2 * edge - ahead) / SPAN, end: edge + ahead, line, crest: line - top - TOLD * high - 14, told: top, learned, rows: Math.max(1, Math.floor((foot - stones - marks - 6 - learned) / high)), stones, wide, high, name: NAME_PX * letters, marks };
}

export default function Three(props: StageProps) {
  useBookPlace(props);
  const now = useNow();
  const { w, h, letters } = useSize();
  const mirror = useLocale() === "ar";
  const book = useBookDays(now);
  const { days, leaves, pages, did, facts } = book;
  const of = useMemo(() => byPage(book.hours.data), [book.hours.data]);
  const today = dayKey(now);
  const bed = useMemo(() => bedFor(w, h, letters), [w, h, letters]);
  const { dock } = frameOf(h);

  const [open, setOpen] = useState<Theme | null>(null);
  const [fact, setFact] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const oldest = useMemo(() => [...leaves.keys()].reduce((a, b) => (a < b ? a : b), today), [leaves, today]);
  // where more was not read yet the way goes on, and it is read while one goes
  const last = Math.max(0, daysBetween(oldest, today) + (did.data?.more || pages.data?.more ? SPAN : 4) - SPAN);
  const { ago, field, go, drag, wheel } = useAlong(bed.px, last, mirror);
  const from = dayAfter(today, 1 - SPAN - ago);
  const to = dayAfter(today, -ago);

  const whole = wholeFrom(did.data, today, of);
  const loaded = did.data !== null;
  useEffect(() => {
    if (loaded && whole > from) void readDidTo(from);
  }, [loaded, whole, from]);
  const lastPage = pages.data?.rows[pages.data.rows.length - 1]?.day ?? today;
  const morePages = pages.data?.more === true && !pages.problem;
  useEffect(() => {
    if (morePages && lastPage > from) void earlierPages();
  }, [morePages, lastPage, from]);

  /** The day the arrows stand on. */
  const [at, setAt] = useState(today);
  const step = (by: number) => {
    const key = dayAfter(at, by);
    if (key > today || daysBetween(key, today) > last + SPAN - 1) return;
    setAt(key);
    const back = daysBetween(key, today);
    if (back < ago) go(back);
    else if (back > ago + SPAN - 1) go(back - SPAN + 1);
  };
  const focus = useRef(false);
  useKeyHandler((e) => {
    if (open || day) return false;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") step(((e.key === "ArrowRight") !== mirror ? 1 : -1) * (e.shiftKey ? 7 : 1));
    else if (e.key === "Home") go(last);
    else if (e.key === "End") {
      setAt(today);
      go(0);
    } else return false;
    focus.current = true;
    return true;
  });
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    document.querySelector<HTMLElement>(`.lm-pp-book-col[data-day="${at}"]`)?.focus({ preventScroll: true });
  }, [at, ago]);
  // words whose day has left the window go with it, rather than be cut
  useLayoutEffect(() => {
    field.current?.querySelectorAll<HTMLElement>("[data-back]").forEach((p) => p.toggleAttribute("data-out", Number(p.dataset.back) > ago + SPAN - 1));
  });
  /** The day whose marks are said: the one that is pointed at, or the one the keyboard is on, whichever came last. */
  const [over, setOver] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const said = over ?? held;
  const dayOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>(".lm-pp-book-col")?.dataset.day ?? null;
  const seen = useMemo(() => marksOf([...leaves.values()].filter((d) => d.key >= from && d.key <= to)), [leaves, from, to]);
  useEscape(day || open ? () => (setDay(null), setOpen(null)) : null);

  const opener = useRef("");
  useReturn(day !== null || open !== null, opener);
  const come = useCallback((key: string) => {
    opener.current = `.lm-pp-book-col[data-day="${key}"]`;
    setAt(key);
    setDay(key);
    setOver(null);
    setHeld(null);
  }, []);
  const show = (theme: Theme, of: string | null = null) => {
    opener.current = of ? `.lm-pp-book-stones [data-fact="${of}"]` : `.lm-pp-book-head [data-theme="${theme}"]`;
    setFact(of);
    setOpen(theme);
  };
  const standing = facts.data?.standing ?? [];
  const style = { "--lm-bk-edge": `${bed.edge}px`, "--lm-bk-line": `${bed.line}px`, "--lm-bk-foot": `${dock}px`, "--lm-bk-top": `${frameOf(h).bar}px`, "--lm-bk-stones": `${bed.stones}px`, "--lm-bk-learned": `${bed.learned}px`, "--lm-bk-ahead": `${bed.end - bed.edge}px`, "--lm-bk-marks": `${bed.marks}px` } as CSSProperties;

  return (
    <div className="lm-pp lm-pp-book" data-lm-pp="book" data-v="three" data-near={day || open ? "" : undefined} style={style}>
      <h1 className="lm-announce">{t("pp.book.title")}</h1>
      {day ? (
        <Near key={day} day={leaves.get(day) ?? emptyDay(day)} hours={book.hours.data ?? PAGE_HOURS} read={whole <= day} now={now} today={today} w={w} edge={bed.edge} mirror={mirror} onBack={() => setDay(null)} onDay={come} />
      ) : open ? (
        <Whole key={open} theme={open} fact={fact} days={days} now={now} onBack={() => setOpen(null)} onOther={(to) => show(to)} />
      ) : (
        <>
          <div className="lm-pp-book-field" data-said={said ? "" : undefined} onWheel={wheel} onPointerOver={(e) => setOver(dayOf(e))} onPointerLeave={() => setOver(null)} onFocus={(e) => e.target.matches(":focus-visible") && (setHeld(dayOf(e)), setOver(null))} onBlur={() => setHeld(null)} {...drag}>
            <i className="lm-pp-book-river" aria-hidden="true" />
            <div ref={field} className="lm-pp-book-days" role="group" aria-label={t("pp.book.three.days")}>
              <World days={leaves} today={today} now={now} bed={bed} chunk={Math.round(ago / CHUNK) * CHUNK} at={at} mirror={mirror} onDay={come} />
              {said ? <Said day={leaves.get(said) ?? emptyDay(said)} now={now} back={daysBetween(said, today)} ago={ago} bed={bed} w={w} /> : null}
            </div>
          </div>
          <Head book={book} from={from} to={to} whole={whole <= from} now={now} today={today} ago={ago} onOpen={show} onToday={() => (setAt(today), go(0))} />
          {isNew(book) ? (
            <div className="lm-pp-book-first">
              <p>{t("pp.book.new")}</p>
              <p>{t("pp.book.new.why")}</p>
            </div>
          ) : null}
          {seen.length ? (
            <p className="lm-pp-book-marks" aria-hidden="true">
              <Marks all={seen} />
            </p>
          ) : null}
          <Stones standing={standing} known={facts.data !== null} onOpen={(id) => show("us", id)} />
        </>
      )}
    </div>
  );
}

// ---------- going along it ----------

/** How far back the end of the window is, in days: the wheel, a hand and the keys move it, and what is drawn follows
 *  without being drawn again; `ago` is where it is in whole days. */
function useAlong(px: number, last: number, mirror: boolean) {
  const field = useRef<HTMLDivElement>(null);
  const place = useRef(0);
  const frame = useRef(0);
  const [ago, setAgo] = useState(0);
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
  mirror: boolean;
  onDay: (key: string) => void;
}
const World = memo(function World({ days, today, now, bed, chunk, at, mirror, onDay }: WorldProps) {
  const { px, end, line, wide: beside, high: tall } = bed;
  // a place in it: px from the end where today is, towards the past
  const back = useCallback((key: string) => daysBetween(key, today) * px, [today, px]);
  const { told, learned, dots } = useMemo(() => layAll(days, back, bed), [days, back, bed]);
  const [first, final] = [chunk - BEYOND, chunk + SPAN + BEYOND];
  const seen = <T,>(all: readonly Laid<T>[]) => all.filter(({ at }) => at / px >= -final && at / px <= -first + 12);
  const keys = Array.from({ length: final - Math.max(0, first) + 1 }, (_, i) => dayAfter(today, -(Math.max(0, first) + i)));
  const most = Math.max(1, ...[...days.values()].map((d) => came(didOn(d)).length));
  const style = (key: string) => ({ insetInlineEnd: end + back(key) }) as CSSProperties;
  const words = (at: number): CSSProperties => ({ insetInlineEnd: end - at - beside, inlineSize: beside });
  const month = dateFormat({ month: "long" });
  const wide = (final - Math.max(0, first)) * px;
  // each day with a little of its neighbours, or the crest would be a row of blocks
  const n = (k: string) => came(didOn(days.get(k))).length;
  const high = keys.map((k) => (n(dayAfter(k, 1)) + 2 * n(k) + n(dayAfter(k, -1))) / 4 / most);
  // the newest is at the end of the row, whichever way it is read
  const x = (i: number) => (mirror ? i * px : wide - i * px);
  const crest = crestOf(high, x, (v) => bed.crest - Math.sqrt(v) * bed.crest * 0.8);
  return (
    <>
      <svg className="lm-pp-book-crest" viewBox={`0 0 ${wide} ${bed.crest}`} style={{ insetInlineEnd: end + Math.max(0, first) * px, inlineSize: wide, blockSize: bed.crest, insetBlockStart: line - bed.crest }} aria-hidden="true">
        <path d={`${crest}V${bed.crest}H${x(0)}Z`} />
      </svg>
      {seen(told).map(({ of, at, row }) => (
        <p key={of.key} className="lm-pp-book-told" data-back={-at / px} data-outcome={of.outcome} style={{ ...words(at), insetBlockStart: bed.told + (TOLD - 1 - row) * tall, "--lm-bk-stem": `${line - bed.told - (TOLD - 1 - row) * tall}px` } as CSSProperties}>
          <span dir="auto">{of.words}</span>
        </p>
      ))}
      {seen(learned).map(({ of, at, row }) => (
        <p key={of.key} className="lm-pp-book-lies" data-back={-at / px} style={{ ...words(at), insetBlockStart: bed.learned + row * tall, "--lm-bk-stem": `${bed.learned - line + row * tall}px` } as CSSProperties}>
          <span dir="auto">{of.fact.line}</span>
        </p>
      ))}
      {dots.filter(({ at }) => at / px >= -final && at / px <= -first).map(({ of, at }) => (
        <i key={of.key} className="lm-pp-book-mark" data-mark="learned" style={{ insetInlineEnd: end - at }} />
      ))}
      {keys.map((key) => {
        const day = days.get(key);
        const things = matters(came(didOn(day)));
        const marks = things.filter(isTelling);
        const gap = Math.min(15, (bed.crest * 0.86) / Math.max(1, marks.length));
        const starts = new Date(noonOf(key)).getDate() === 1;
        return (
          <button key={key} type="button" className="lm-pp-book-col" data-day={key} data-page={day?.page ? "" : undefined} tabIndex={key === at ? 0 : -1} style={{ ...style(key), inlineSize: px, marginInlineEnd: -px / 2 }} aria-label={nameOf(key, day, now)} onClick={() => onDay(key)}>
            <span className="lm-pp-book-stack" aria-hidden="true">
              {marks.map((i, n) => (
                <i key={i.id} className="lm-pp-book-mark" data-mark={markOf(i)} style={{ insetBlockEnd: 12 + n * gap }} />
              ))}
            </span>
            <i className="lm-pp-book-light" aria-hidden="true" />
            <span className="lm-pp-book-date" data-back={(back(key) + bed.name - bed.edge) / px} data-always={starts || key === today || undefined} aria-hidden="true">
              {key === today ? t("pp.book.today") : starts ? month.format(noonOf(key)) : dayName(key, now)}
            </span>
          </button>
        );
      })}
    </>
  );
});

/** What a day holds, for who hears it. */
function nameOf(key: string, day: Day | undefined, now: number): string {
  const n = came(didOn(day)).length;
  const learned = learnedOn(day).filter((l) => l.how !== "gone").length;
  const marks = marksOf(day ? [day] : []).filter(({ mark }) => mark !== "page" && mark !== "learned");
  return [dayTitle(key, now), day?.page ? t("pp.book.three.wrote") : "", n ? t("pp.book.did.n", { n }) + (marks.length ? `: ${andList(marks.map(wordsOf))}` : "") : "", learned ? t("pp.book.you.learned", { n: learned }) : ""].filter(Boolean).join(". ");
}

/** The marks of the river, in the order they are named. */
const MARKS = ["run", "memory", "action", "failed", "waiting", "page", "learned"] as const;
type Mark = (typeof MARKS)[number];
interface Counted {
  mark: Mark;
  n: number;
}
/** How it ended says more than what kind it was, where it ended badly or waits. A schedule has a mark only then. */
const markOf = (i: AloneItem): Mark => (i.outcome === "failed" || i.outcome === "waiting" ? i.outcome : i.kind === "schedule" ? "waiting" : i.kind);

/** The marks these days have, each with how often. */
function marksOf(days: readonly Day[]): Counted[] {
  const n = new Map<Mark, number>();
  const add = (mark: Mark, by: number) => by && n.set(mark, (n.get(mark) ?? 0) + by);
  for (const d of days) {
    for (const i of matters(came(didOn(d))).filter(isTelling)) add(markOf(i), 1);
    add("page", d.page ? 1 : 0);
    add("learned", learnedOn(d).filter((l) => l.how === "kept" || l.how === "changed").length);
  }
  return MARKS.flatMap((mark) => (n.has(mark) ? [{ mark, n: n.get(mark) as number }] : []));
}
const wordsOf = ({ mark, n }: Counted) => (n > 1 ? t("pp.book.mark.times", { what: t(`pp.book.mark.${mark}`), n }) : t(`pp.book.mark.${mark}`));

/** Each mark as it is drawn, and what it says; `counted` with how often. */
function Marks({ all, counted }: { all: readonly Counted[]; counted?: boolean }) {
  return all.map((m) => (
    <span key={m.mark}>
      <i className="lm-pp-book-mark" data-mark={m.mark} />
      {counted ? wordsOf(m) : t(`pp.book.mark.${m.mark}`)}
    </span>
  ));
}

/** Under the day that is pointed at: its name, and its marks in words. It leans to the side that has room, so that it never
 *  leaves the window. */
function Said({ day, now, back, ago, bed, w }: { day: Day; now: number; back: number; ago: number; bed: Bed; w: number }) {
  const room = w - 2 * bed.edge;
  const along = Math.max(0, Math.min(room, bed.end - bed.edge + (back - ago) * bed.px));
  return (
    <p className="lm-pp-book-said" aria-hidden="true" style={{ insetInlineEnd: bed.edge + along + ago * bed.px, maxInlineSize: room, "--lm-bk-lean": `${(along / room) * 100}%` } as CSSProperties}>
      <b>{dayName(day.key, now)}</b>
      <Marks all={marksOf([day])} counted />
    </p>
  );
}

/** A look of a schedule is told by the height of its day; a night's work, a step into the world, what she kept, and what
 *  waits for the person each have their mark. */
const isTelling = (i: AloneItem) => i.kind !== "schedule" || i.outcome === "waiting";
/** In a few words: of a night's work the goal it was for says more than how it went. */
const tellOf = (i: AloneItem) => (i.kind === "run" && i.why ? i.why : whatOf(i));

/** What has words beside its day. Over the line one thing of a day, the most telling first; under it what she learned,
 *  the newest first. `at` counts backwards from today, so both read on towards it. */
function layAll(days: ReadonlyMap<string, Day>, back: (key: string) => number, { rows, wide }: Bed) {
  const all = [...days.values()].sort((a, b) => b.key.localeCompare(a.key));
  const tops = all.flatMap((d) => {
    const top = matters(came(didOn(d)))[0];
    return top ? [{ of: { key: d.key, words: tellOf(top), outcome: top.outcome, rank: top.kind === "schedule" ? 1 : 0 }, at: -back(d.key), wide }] : [];
  });
  const told = layRows([...tops.filter((x) => !x.of.rank), ...tops.filter((x) => x.of.rank)], TOLD).laid;
  const lies = all.flatMap((d) => learnedOn(d).filter((l) => l.how === "kept" || l.how === "changed").map((of: Learned) => ({ of, at: -back(d.key), wide })));
  const { laid, left } = layRows(lies, rows);
  return { told, learned: laid, dots: left };
}

// ---------- what is said over it ----------

interface HeadProps {
  book: ReturnType<typeof useBookDays>;
  from: string;
  to: string;
  whole: boolean;
  now: number;
  today: string;
  ago: number;
  onOpen: (theme: Theme) => void;
  onToday: () => void;
}
/** The stretch that is seen, in one sentence; each part of it leads to where it is whole. */
function Head({ book: { leaves, facts, pages, did }, from, to, whole, ago, onOpen, onToday }: HeadProps) {
  const inside = [...leaves.values()].filter((d) => d.key >= from && d.key <= to);
  const n = {
    did: inside.reduce((a, d) => a + came(didOn(d)).length, 0),
    page: inside.filter((d) => d.page).length,
    you: inside.reduce((a, d) => a + learnedOn(d).filter((l) => l.how === "kept" || l.how === "changed").length, 0),
    us: facts.data?.standing?.length ?? 0,
  };
  const known = { did: whole && did.data, page: pages.data, you: facts.data, us: facts.data };
  return (
    <header className="lm-pp-book-head">
      <p>
        <span>{stretch(from, to)}</span>
        {ago > 0 ? (
          <button type="button" className="lm-pp-book-do" onClick={onToday}>
            {t("pp.book.three.today")}
          </button>
        ) : null}
      </p>
      <nav aria-label={t("pp.book.two.themes")}>
        {THEMES.map((k) => (
          <button key={k} type="button" data-theme={k} data-yours={k === "you" || k === "us" ? "" : undefined} onClick={() => onOpen(k)}>
            {known[k] && n[k] ? t(`pp.book.three.${k}`, { n: n[k] }) : t(NAME[k])}
          </button>
        ))}
      </nav>
    </header>
  );
}

/** What they agreed on, on the bed of it: it stays, wherever one goes. */
function Stones({ standing, known, onOpen }: { standing: readonly MemoryRow[]; known: boolean; onOpen: (id: string | null) => void }) {
  if (!known) return null;
  const all = [...standing].sort((a, b) => b.created.localeCompare(a.created));
  return (
    <ul className="lm-pp-book-stones" aria-label={t("pp.book.agreed")}>
      {all.slice(0, STONES).map((f) => (
        <li key={f.id}>
          <button type="button" data-fact={f.id} onClick={() => onOpen(f.id)}>
            <i aria-hidden="true" />
            <span dir="auto">{f.line}</span>
          </button>
        </li>
      ))}
      {all.length > STONES ? (
        <li>
          <button type="button" className="lm-pp-book-do" onClick={() => onOpen(null)}>
            {t("pp.book.one.more", { n: all.length - STONES })}
          </button>
        </li>
      ) : null}
      <li>
        {all.length ? (
          <button type="button" data-next="" onClick={() => writeAsk(t("pp.book.teach.always.words"))}>
            <i aria-hidden="true" />
            <span>{t("pp.book.teach.always")}</span>
          </button>
        ) : (
          <Teach lead={t("pp.book.agreed.none")} />
        )}
      </li>
    </ul>
  );
}

// ---------- near to a day ----------

const NAMED = [0, 6, 12, 18] as const;

interface NearProps {
  day: Day;
  hours: PageHours;
  read: boolean;
  now: number;
  today: string;
  w: number;
  edge: number;
  mirror: boolean;
  onBack: () => void;
  onDay: (key: string) => void;
}
/** The line is one day now, from the hour of the page before to the hour of its own: what she did stands at its time, and
 *  under it is the day whole. */
function Near({ day, hours, read, now, today, w, edge, mirror, onBack, onDay }: NearProps) {
  const ref = useVisit();
  const did = useBook((s) => s.did);
  const pages = useBook((s) => s.pages);
  const [fact, setFact] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const { key, page } = day;
  const things = matters(came(day.did));
  const { from, to: ends } = spanOf(key, hours);
  const share = (at: number) => Math.max(0, Math.min(1, (at - from) / (ends - from)));
  const place = (at: number) => `${share(at) * 100}%`;
  const rows = layRows(things.map((of) => ({ of, at: share(Date.parse(of.at)) * (w - 2 * edge), wide: 22 })), 4, 2);
  const named = [-1, 0, 1].flatMap((d) => NAMED.map((hour) => ({ hour, at: new Date(noonOf(dayAfter(key, d))).setHours(hour, 0, 0, 0) }))).filter(({ at }) => at > from && at < ends);
  const [before, after] = [dayAfter(key, -1), dayAfter(key, 1)];
  useKeyHandler((e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return false;
    const to = (e.key === "ArrowRight") !== mirror ? after : before;
    if (to <= today) onDay(to);
    return true;
  });
  const learned = day.learned.filter((l) => l.how !== "gone");
  const later = { did: matters(came(day.later.did)), learned: day.later.learned.filter((l) => l.how !== "gone") };
  return (
    <section ref={ref} tabIndex={-1} className="lm-pp-book-near" aria-label={dayTitle(key, now)}>
      <header>
        <button type="button" className="lm-pp-book-do" onClick={onBack}>
          {t("pp.book.back")}
        </button>
        <h2>{dayTitle(key, now)}</h2>
        <nav>
          <button type="button" className="lm-pp-book-do" data-hers="" onClick={() => onDay(before)}>
            {t("pp.book.three.before")}
          </button>
          <button type="button" className="lm-pp-book-do" data-hers="" disabled={after > today} onClick={() => onDay(after)}>
            {t("pp.book.three.after")}
          </button>
        </nav>
      </header>
      <div className="lm-pp-book-hours" aria-hidden="true">
        {rows.laid.map(({ of, row }) => (
          <span key={of.id} data-outcome={of.outcome} data-lit={lit === of.id || undefined} title={`${clockOf(of.at)} ${whatOf(of)}`} style={{ insetInlineStart: place(Date.parse(of.at)), insetBlockEnd: 34 + row * 21 }}>
            <Shape kind={of.kind} />
          </span>
        ))}
        {page ? <i className="lm-pp-book-light" style={{ insetInlineStart: place(Date.parse(page.at)) }} /> : null}
        {key === today && now < ends ? <i data-now="" style={{ insetInlineStart: place(now) }} /> : null}
        {named.map(({ hour, at }) => (
          <small key={at} style={{ insetInlineStart: place(at) }}>
            {hourWord(hour)}
          </small>
        ))}
      </div>
      <div className="lm-pp-book-day2">
        <div className="lm-pp-book-scroll">
          {page ? (
            <>
              <PageWords page={page} />
              <PageDoors ids={page.projects} />
            </>
          ) : pages.data ? (
            <div className="lm-pp-book-words" data-none="">
              <p>{t(key === today ? "pp.book.page.none.today" : "pp.book.page.none")}</p>
            </div>
          ) : null}
          <Waiting part={pages} />
          {pages.data ? <PageDeeds day={key} there={page !== null} /> : null}
        </div>
        <div className="lm-pp-book-scroll">
          <section className="lm-pp-book-part">
            <h3>{read && things.length ? t("pp.book.did.n", { n: things.length }) : t("pp.book.did")}</h3>
            {things.length ? (
              <ul onPointerLeave={() => setLit(null)} onPointerOver={(e) => setLit((e.target as Element).closest<HTMLElement>("[data-did]")?.dataset.did ?? null)}>
                {things.map((i) => (
                  <DidRow key={i.id} item={i} now={now} on={key} />
                ))}
              </ul>
            ) : read ? (
              <p className="lm-pp-book-quiet">{t(day.did.length ? "pp.book.did.idle.day" : "pp.book.did.none.day")}</p>
            ) : (
              <Waiting part={{ data: null, problem: did.problem }} />
            )}
          </section>
          {learned.length ? (
            <section className="lm-pp-book-part" data-yours="">
              <h3>{t("pp.book.you.learned", { n: learned.length })}</h3>
              <ul>
                {learned.map((l) => (
                  <Fact key={l.key} fact={l.fact as MemoryRow} open={fact === l.key} onOpen={(on) => setFact(on ? l.key : null)} />
                ))}
              </ul>
            </section>
          ) : null}
          {later.did.length || later.learned.length ? (
            <section className="lm-pp-book-part" data-later="">
              <h3>{t("pp.book.later")}</h3>
              <ul>
                {later.did.map((i) => (
                  <DidRow key={i.id} item={i} now={now} />
                ))}
                {later.learned.map((l) => (
                  <Fact key={l.key} fact={l.fact as MemoryRow} open={fact === l.key} onOpen={(on) => setFact(on ? l.key : null)} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <SaidLine />
    </section>
  );
}

/** One of the four, whole, over the river. */
function Whole({ theme, fact, days, now, onBack, onOther }: { theme: Theme; fact: string | null; days: ReadonlyMap<string, Day>; now: number; onBack: () => void; onOther: (theme: Theme) => void }) {
  const ref = useVisit();
  return (
    <section ref={ref} tabIndex={-1} className="lm-pp-book-whole" aria-label={t(NAME[theme])}>
      <header>
        <nav aria-label={t("pp.book.two.themes")}>
          <button type="button" className="lm-pp-book-do" onClick={onBack}>
            {t("pp.book.back")}
          </button>
          {THEMES.filter((k) => k !== theme).map((k) => (
            <button key={k} type="button" className="lm-pp-book-do" data-hers={k === "did" || k === "page" ? "" : undefined} onClick={() => onOther(k)}>
              {t(NAME[k])}
            </button>
          ))}
        </nav>
        <h2>{t(NAME[theme])}</h2>
      </header>
      <Inside theme={theme} days={days} now={now} first={fact} />
      <SaidLine />
    </section>
  );
}
