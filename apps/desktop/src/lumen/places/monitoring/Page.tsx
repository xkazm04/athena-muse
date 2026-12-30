// Monitoring (ADR 0197): every account she thinks with is a lane, and time runs along it. On one side of her stand
// the monthly subscriptions: their light is what is left, it sinks as they are used and is full again when they start
// again. On the other stand the paid API keys: theirs is money, and it grows. A day is as wide on both sides, and now
// stands in the middle of each. The page says little by itself: a name, a figure, the devices at work, and what the
// person has to know. The rest is told of the lane that is pointed at or reached with the keys.

import { type CSSProperties, memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { UsageWay } from "../../../lib/contract";
import { firstOf, hereOn, shareOf } from "../../around/model";
import { nameOf } from "../../around/words";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { frameOf, poseFor } from "../../home/poses";
import { comma, dateFormat } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { useFromCorner } from "../../shell/corner";
import { HillShape, Patterns } from "./Chart";
import { useMoment } from "./clock";
import { heightOf } from "./hill";
import { type Axis, axisOf, BESIDE, highsOf, hoursBack, LEAST, limitFor, marksOf, namedOf, SCALES, type ScaleKey, standAt, STEP, TALL, TWO_LINES } from "./lanes";
import { accountsOf, billOf, type HalfKey, halfOf, idle, lit, monthKey, needs } from "./model";
import { Door, Foot, type FaceProps, Goes, HeadLine, Monitoring, useHeight, useWindow, WayMark } from "./parts";
import { readLane, useSpans } from "./spans";
import { loadCalled, showCalled, useWatch } from "./store";
import { useViews } from "./view";
import { billWord, calledOf, figureOf, needWord, shareWord, tellOf, worthWord } from "./words";

/** The line may rise to this share of the window before a lane has to wait behind "more", and with few lanes it lies as
 *  low as that one, where each still has so much room, px. */
const HIGHEST = 0.24;
const LOWEST = 0.44;
const AMPLE = 190;
/** With no lane at all it lies as low as at Home, and she is as much larger there. */
const ALONE = { line: 0.56, wide: 0.13 };
/** Under the line the calls have so much room, px, and under them what a half is called and comes to; under the last
 *  lane the days have so much. */
const CALLS = 14;
const TITLE = 44;
const DAYS = 36;
/** A half lies on a card (ADR 0212): so far out of what is on it, px. */
const CARD = 18;
/** The card of a half with nothing in it is so high under its title, px. */
const INVITE = 74;
/** The names stand between the halves, under her. They are never cut: they take as much of a half as they need, from this
 *  share up to that one. */
const NAMES = { least: 0.34, most: 0.6 };
/** Between the two halves, and between the names and their lanes, px. */
const BETWEEN = 56;
const OFF = 22;
const HALVES: readonly HalfKey[] = ["plan", "key"];

/** Where she stands: between the halves, and as high as the line. */
const usePlace = create<{ x: number; ly: number; wide?: number } | null>(() => null);

export function MonitoringPlace() {
  const deep = useViews((s) => s.stack.length > 0);
  return <Monitoring Face={Lanes} seat={deep ? <Away /> : <Her />} />;
}

/** While a whole view is open she looks through her window in the corner, as on every other page. */
function Away() {
  useFromCorner();
  return null;
}

function Her() {
  const { w, h } = useWindow();
  const at = usePlace();
  const stand = useMemo(() => (at ? standAt(at.x, at.ly, w, h, at.wide) : poseFor("far", w, h)), [at, w, h]);
  return <Seat id="home" stand={stand} />;
}

const weightOf = (way: UsageWay, now: number) => (needs(way) ? "needs" : idle(way, now) ? "idle" : "calm");

const Lanes = memo(function Lanes({ across, atOnce, w, h, grown, bottom: foot, mirror }: FaceProps) {
  const [scale, setScale] = useState<ScaleKey>("week");
  const now = useMoment(STEP[scale], across);
  const [saying, setSaying] = useState(0);
  const [need, setNeed] = useState<Record<HalfKey, number>>({ plan: 0, key: 0 });
  const onNeed = useCallback((half: HalfKey, px: number) => setNeed((n) => (n[half] === px ? n : { ...n, [half]: px })), []);
  useEffect(() => showCalled(hoursBack(scale)), [scale]);
  const halves = useMemo(() => HALVES.map((half) => ({ half, ways: halfOf(across.ways, half, now) })), [across, now]);
  const { bar } = frameOf(h);
  const edge = Math.max(28, w * 0.05);
  const bottom = foot - DAYS * grown;
  const title = CALLS + TITLE * grown;
  // the line lies as at Home; where that leaves too little for the lanes it rises, but never into what is said over it
  const most = Math.max(1, ...halves.map((x) => x.ways.length));
  const calm = Math.min(...halves.map((x) => bottom - title - x.ways.reduce((a, way) => a + (needs(way) ? TWO_LINES : (LEAST + TWO_LINES) / 2) * grown, 0)), bottom - title - most * LEAST * grown);
  const none = !accountsOf(across.ways).length;
  const ample = none ? h * ALONE.line : Math.min(h * LOWEST, bottom - title - most * AMPLE * grown);
  const ly = Math.round(Math.max(bar + saying + 26, h * HIGHEST, Math.min(poseFor("far", w, h).ly, calm), ample)) + 0.5;
  const top = ly + title;
  useLayoutEffect(() => usePlace.setState({ x: w / 2, ly, ...(none ? { wide: ALONE.wide } : {}) }, true), [w, ly, none]);
  // her hair flies to the left, whichever way the page is read: what is said stands on the other side of her
  const beside = w / 2 - edge - ((ly - bar) / TALL) * BESIDE;

  const wide = w / 2 - BETWEEN / 2 - edge;
  // both have as much for their names, or a day would not be as wide on both sides
  const names = Math.max(wide * NAMES.least, Math.min(Math.max(need.plan, need.key), wide * NAMES.most));
  const long = wide - names - OFF;
  const starts = { plan: edge, key: w - edge - long };
  // what a scale shows of the past is asked for while it is being pressed
  const soon = (next: ScaleKey) => {
    void loadCalled(hoursBack(next));
    across.ways.forEach((way) => readLane(way, next));
  };

  return (
    <div className="lm-monitoring__lanes" style={{ "--lm-ly": `${ly}px` } as CSSProperties}>
      <Says wide={beside} high={saying} ly={ly} onHigh={setSaying}>
        <HeadLine across={across} now={now} />
      </Says>
      <i className="lm-monitoring__line" aria-hidden="true" />
      <div className="lm-monitoring__when" style={mirror ? { insetInlineEnd: edge - 10 } : { insetInlineStart: edge - 10 }}>
        <Goes />
        {none ? null : (
          <div className="lm-monitoring__scale" role="group" aria-label={t("monitoring.scale")}>
            {SCALES.map((s) => (
              <button key={s} type="button" className="lm-monitoring__pick" aria-pressed={s === scale} onPointerDown={() => soon(s)} onClick={() => setScale(s)}>
                {t(`monitoring.scale.${s}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      {halves.map(({ half, ways }) => (
        <Half
          key={half}
          half={half}
          ways={ways}
          atOnce={atOnce}
          scale={scale}
          now={now}
          mirror={mirror}
          w={w}
          h={h}
          grown={grown}
          ly={ly}
          top={top}
          bottom={bottom}
          left={starts[half]}
          long={long}
          nameAt={half === "plan" ? starts.plan + long + OFF : starts.key - OFF - names}
          nameWide={names}
          onNeed={onNeed}
        />
      ))}
      <Foot across={across} />
    </div>
  );
});

/** Goes up when letters came that were not there: what was measured before is not so wide any more. */
function useFonts(): number {
  const [came, setCame] = useState(0);
  useEffect(() => {
    const again = () => setCame((n) => n + 1);
    document.fonts?.addEventListener("loadingdone", again);
    return () => document.fonts?.removeEventListener("loadingdone", again);
  }, []);
  return came;
}

interface HalfProps {
  half: HalfKey;
  ways: UsageWay[];
  atOnce: boolean;
  scale: ScaleKey;
  now: number;
  mirror: boolean;
  w: number;
  h: number;
  grown: number;
  ly: number;
  top: number;
  bottom: number;
  /** Where its lanes begin and how long they are, and where its names stand, px. */
  left: number;
  long: number;
  nameAt: number;
  nameWide: number;
  /** So much its names would like to have, px. */
  onNeed(half: HalfKey, px: number): void;
}

const Half = memo(function Half({ half, ways, atOnce, scale, now, mirror, w, h, grown, ly, top, bottom, left, long, nameAt, nameWide, onNeed }: HalfProps) {
  const axis = useMemo(() => axisOf(scale, now, left, left + long / 2, left + long), [scale, now, left, long]);
  const id = useId().replace(/[^\w-]/g, "");
  const [first, setFirst] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const withPage = useRef(atOnce);
  useEffect(() => void (withPage.current = false), []);
  const from = first < ways.length ? first : 0;
  const highs = highsOf(ways.slice(from).map((way) => weightOf(way, now)), bottom - top, grown);
  const n = highs.length;
  const shown = useMemo(() => ways.slice(from, from + n), [ways, from, n]);
  const tops = highs.map((_, i) => top + highs.slice(0, i).reduce((a, b) => a + b, 0));
  const under = shown.length ? tops[shown.length - 1]! + highs[shown.length - 1]! : top;
  const tight = highs.map((high) => high < TWO_LINES * grown);
  const said = shown.map((way, i) => `${way.id}${way.room}${tight[i]}`).join();
  const called = ways.map(calledOf);
  const fonts = useFonts();
  useLayoutEffect(() => {
    // all of them are let go first and read then, or the page would be laid out twice for each
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(".lm-monitoring__lanename > span") ?? [])];
    for (const row of rows) row.style.inlineSize = "max-content";
    const widest = Math.max(0, ...rows.map((row) => row.offsetWidth));
    for (const row of rows) row.style.inlineSize = "";
    onNeed(half, widest + 2);
  }, [said, scale, now, w, grown, fonts, half, onNeed]);

  useEffect(() => shown.forEach((way) => readLane(way, scale)), [shown, scale]);

  const px = useCallback((x: number) => (mirror ? w - x : x), [mirror, w]);
  const start = Math.min(left, nameAt);
  const across = Math.max(left + long, nameAt + nameWide) - start;
  return (
    <section className="lm-monitoring__half" data-half={half} aria-labelledby={`${id}-title`}>
      <i className="lm-monitoring__card" aria-hidden="true" style={{ insetInlineStart: start - CARD, inlineSize: across + 2 * CARD, insetBlockStart: ly + CALLS, blockSize: (ways.length ? under + DAYS * grown : top + INVITE * grown) - ly - CALLS }} />
      <HalfName id={`${id}-title`} half={half} ways={ways} now={now} fit={`${across} ${grown} ${fonts}`} style={{ insetInlineStart: start, inlineSize: across, insetBlockStart: ly + CALLS + 9 }} />
      {ways.length ? (
        <>
          <svg className="lm-monitoring__time" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <Patterns id={id} />
            {marksOf(scale, axis).map((at) => (
              <line key={at} className="lm-monitoring__daymark" x1={px(axis.x(at))} x2={px(axis.x(at))} y1={top} y2={under} />
            ))}
            <Called ways={ways} scale={scale} axis={axis} px={px} now={now} y={ly + 2} />
            <line className="lm-monitoring__nowline" x1={px(axis.now)} x2={px(axis.now)} y1={top} y2={under} />
            {shown.map((way, i) => (
              <Lane key={way.id} way={way} scale={scale} base={tops[i]! + highs[i]! * 0.88} room={highs[i]! * 0.76} axis={axis} px={px} now={now} id={id} />
            ))}
          </svg>
          <ul ref={list} className="lm-monitoring__lanelist" aria-label={t(`monitoring.half.${half}`)}>
            {shown.map((way, i) => (
              <Row key={way.id} way={way} scale={scale} now={now} i={i} last={i > 0 && i === shown.length - 1} tight={tight[i]!} withPage={withPage.current} shared={called.indexOf(calledOf(way)) !== called.lastIndexOf(calledOf(way))} style={{ insetInlineStart: start - 12, inlineSize: across + 24, insetBlockStart: tops[i]!, blockSize: highs[i]! }} names={{ from: nameAt - start + 12, wide: nameWide }} />
            ))}
          </ul>
          <Days scale={scale} axis={axis} grown={grown} under={under + 6} />
          {ways.length > shown.length ? (
            <button type="button" className="lm-monitoring__link lm-monitoring__turn" style={{ insetInlineStart: nameAt, insetBlockStart: under + 2 }} onClick={() => setFirst(from + shown.length >= ways.length ? 0 : from + shown.length)}>
              {t("monitoring.more", { n: ways.length - shown.length })}
            </button>
          ) : null}
        </>
      ) : (
        <p className="lm-monitoring__invite" style={{ insetInlineStart: start, inlineSize: across, insetBlockStart: top + 10 }}>
          <span>{t(`monitoring.half.${half}.empty`)}</span>
          <a className="lm-monitoring__link" data-yours="" href="#settings/engine">
            {t(`monitoring.half.${half}.add`)}
          </a>
        </p>
      )}
    </section>
  );
});

/** What this computer did, under the line of its half: each call where it was, as far back as the axis reaches. */
function Called({ ways, scale, axis, px, now, y }: { ways: UsageWay[]; scale: ScaleKey; axis: Axis; px(x: number): number; now: number; y: number }) {
  const called = useWatch((s) => s.called[hoursBack(scale)]);
  const d = useMemo(() => {
    const engines = new Set(ways.map((way) => way.engine));
    const at = (called ?? []).flatMap((c) => (engines.has(c.engine) ? c.at.map((s) => s * 1000) : []));
    return at.filter((x) => x > axis.from && x <= now).map((x) => `M${px(axis.x(x)).toFixed(1)} ${y}v8`).join("");
  }, [called, ways, axis, px, now, y]);
  return <path className="lm-monitoring__called-at" d={d} />;
}

/** What a half is called, and its one sum. Where there is no room for all of that, the sum leaves out what the month will
 *  come to: each lane still tells it. `fit`: what the room depends on. */
function HalfName({ id, half, ways, now, fit, style }: { id: string; half: HalfKey; ways: UsageWay[]; now: number; fit: string; style: CSSProperties }) {
  const ref = useRef<HTMLElement>(null);
  const [brief, setBrief] = useState(false);
  const bill = billWord(billOf(ways));
  useLayoutEffect(() => setBrief(false), [fit, bill]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !brief && el.scrollWidth > el.clientWidth + 1) setBrief(true);
  }, [brief, fit, bill]);
  return (
    <header ref={ref} className="lm-monitoring__halfname" style={style}>
      <h2 id={id}>{t(`monitoring.half.${half}`)}</h2>
      {ways.length ? <Sum half={half} ways={ways} now={now} brief={brief} /> : null}
    </header>
  );
}

/** The one sum of a half; it leads to where the money went. */
function Sum({ half, ways, now, brief }: { half: HalfKey; ways: UsageWay[]; now: number; brief: boolean }) {
  // null while it is not known
  const worth = useWatch((s) => s.ledger && (s.ledger.months?.find((m) => m.month === monthKey(now))?.plan_usd ?? 0));
  if (half === "key")
    return (
      <Door to={{ kind: "went", of: "billed" }} door="went:key" className="lm-monitoring__link">
        {billWord({ ...billOf(ways), ...(brief ? { ahead: null } : {}) })}
      </Door>
    );
  if (worth === null) return null;
  return (
    <Door to={{ kind: "went", of: "plan" }} door="went:plan" className="lm-monitoring__link">
      {worthWord(worth)}
    </Door>
  );
}

interface RowProps {
  way: UsageWay;
  scale: ScaleKey;
  now: number;
  i: number;
  last: boolean;
  tight: boolean;
  /** Another in its half is called the same: it says on which computer it is. */
  shared: boolean;
  /** It stood there when the page came in, and came in with it. */
  withPage: boolean;
  style: CSSProperties;
  names: { from: number; wide: number };
}

/** What a lane is called, its figure and where it is used now; and what it keeps to itself until it is pointed at. */
function Row({ way, scale, now, i, last, tight, shared, withPage, style, names }: RowProps) {
  const [still] = useState(withPage);
  const limit = limitFor(way, scale);
  const share = way.kind === "plan" && way.state === "ok" && limit && limit !== firstOf(way) ? shareOf(limit) : null;
  // the figure is of the limit that is drawn, which is not always the one that ends first
  const { figure, of } = share ? { figure: shareWord(1 - share.used), of: t("monitoring.left") } : figureOf(way, now);
  const [need, tell] = [needWord(way, now), tellOf(way, now)];
  const tells = <Devices way={way} shared={shared} tight={tight} />;
  const needed = need ? <span className="lm-monitoring__need">{need}</span> : null;
  return (
    <li data-room={way.room} data-lit={lit(way) ? "" : undefined} data-idle={idle(way, now) ? "" : undefined} data-with-page={still ? "" : undefined} style={{ ...style, "--lm-i": i } as CSSProperties}>
      <Door to={{ kind: "way", id: way.id }} door={`way:${way.id}`} className="lm-monitoring__lane" label={t("monitoring.open", { way: nameOf(way), how: [`${figure} ${of}`.trim(), need, ...tell].filter(Boolean).join(comma()) })}>
        <span className="lm-monitoring__lanename" data-tight={tight ? "" : undefined} style={{ insetInlineStart: names.from, inlineSize: names.wide }}>
          <span>
            <WayMark way={way} />
            <b dir="auto">{calledOf(way)}</b>
            {tight ? tells : null}
            <em>
              {figure} {of && !(tight && figure) ? <small>{of}</small> : null}
            </em>
          </span>
          {tight ? null : (
            <span>
              {tells}
              {needed}
            </span>
          )}
        </span>
        {tell.length ? (
          <span className="lm-monitoring__lanetip" data-over={last ? "" : undefined} style={{ insetInlineStart: names.from }}>
            {tell.map((words) => (
              <span key={words}>{words}</span>
            ))}
          </span>
        ) : null}
      </Door>
    </li>
  );
}

/** The devices at work on it now. One of another computer says whose it is, also when nobody uses it, and so does one of
 *  this computer that has a namesake. In one line there is room for the idle one only where it tells two apart. */
function Devices({ way, shared, tight }: { way: UsageWay; shared: boolean; tight: boolean }) {
  const at = way.on.filter((o) => o.online && o.in_use);
  const here = hereOn(way);
  const on = at.length ? at : here ? (shared ? [here] : []) : way.on.slice(0, 1);
  if (!on.length || (tight && !shared && !at.length)) return null;
  return (
    <strong>
      <i className="lm-monitoring__dot" data-lit={at.length ? "" : undefined} />
      <bdi>{on.map((o) => o.name).join(comma())}</bdi>
    </strong>
  );
}

/** Px a day wants to have its name under the lanes. */
const NAMED = 58;

function Days({ scale, axis, grown, under }: { scale: ScaleKey; axis: Axis; grown: number; under: number }) {
  // Arabic has no short names of months
  const month = useLocale() === "ar" ? "numeric" : "short";
  const day = scale === "day" ? dateFormat({ hour: "numeric" }) : dateFormat({ day: "numeric", month });
  const night = dateFormat({ weekday: "short" });
  const room = NAMED * grown;
  return (
    <ol className="lm-monitoring__days" aria-hidden="true" style={{ insetBlockStart: under }}>
      {namedOf(scale, axis, room).map((at) => {
        const x = axis.x(at);
        return Math.abs(x - axis.now) > room * 0.85 && x > axis.left + room * 0.34 && x < axis.right - room * 0.34 ? (
          <li key={at} style={{ insetInlineStart: x }}>
            {(scale === "day" && new Date(at).getHours() === 0 ? night : day).format(at)}
          </li>
        ) : null;
      })}
      <li data-now="" style={{ insetInlineStart: axis.now }}>
        {t("monitoring.chart.now")}
      </li>
    </ol>
  );
}

/** Where an element stands when nothing moves it, px of the window: a page that comes in is not there yet. */
function placeOf(el: HTMLElement) {
  let [left, top] = [0, 0];
  for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) [left, top] = [left + e.offsetLeft, top + e.offsetTop];
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

/** What is said over the line, in the room beside her. She steps back behind it, if a word still reaches her. `high` and
 *  `ly`: how high that is, and where the line lies. */
function Says({ wide, high, ly, onHigh, children }: { wide: number; high: number; ly: number; onHigh(px: number): void; children: React.ReactNode }) {
  const ref = useHeight(onHigh);
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  const { w, h } = useWindow();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !her || !there) return;
    const box = placeOf(el);
    if (box.right > box.left) her.words(box);
    return () => her.words(null);
  }, [ref, her, there, w, h, wide, high, ly]);
  return (
    <div ref={ref} className="lm-monitoring__lanesay" style={{ inlineSize: wide }}>
      {children}
    </div>
  );
}

interface LaneProps {
  way: UsageWay;
  scale: ScaleKey;
  base: number;
  room: number;
  axis: Axis;
  px(x: number): number;
  now: number;
  id: string;
}

const Lane = memo(function Lane({ way, scale, base, room, axis, px, now, id }: LaneProps) {
  const limit = limitFor(way, scale);
  const spans = useSpans(way, limit, now);
  // beyond the ends of the axis a shape goes on, and is cut there
  const scaled = useMemo(() => ({ x: (at: number) => px(axis.now + (at - now) * axis.per), y: heightOf(way.kind === "key" ? "key" : "plan", base, room), floor: base }), [axis, px, now, way.kind, base, room]);
  const { y } = scaled;
  const seen = spans.filter((s) => s.to > axis.from && s.from < axis.to);
  const running = spans.find((s) => s.now);
  const last = running?.read[running.read.length - 1];
  const without = !running ? null : way.room === "out" && (way.kind === "key" || limit === firstOf(way)) ? now : running.full;
  const [a, b] = [px(axis.left), px(axis.right)].sort((p, q) => p - q) as [number, number];
  const clip = `${id}-${way.id.replace(/[^\w-]/g, "")}`;
  const unused = way.kind === "key" && !last?.used;
  return (
    <g data-room={way.room} className="lm-monitoring__laneart">
      <clipPath id={clip}>
        <rect x={a} width={b - a} y={base - room - 14} height={room + 20} />
      </clipPath>
      <line className="lm-monitoring__ground" x1={a} x2={b} y1={base} y2={base} data-dots={spans.length ? undefined : ""} />
      <g clipPath={`url(#${clip})`}>
        {unused ? null : seen.map((s) => <HillShape key={s.to} span={s} scale={scaled} id={id} />)}
        {/* a budget is what the money may grow to */}
        {way.spent?.budget_usd && running ? <line className="lm-monitoring__budget" x1={scaled.x(running.from)} x2={scaled.x(running.to)} y1={y(1)} y2={y(1)} /> : null}
        {running && without !== null ? <rect x={Math.min(scaled.x(without), scaled.x(running.to))} width={Math.max(2, Math.abs(scaled.x(running.to) - scaled.x(without)))} y={base - room} height={room} fill={`url(#${id}-gap)`} /> : null}
        {unused
          ? null
          : seen.map((s) => (
              <g key={s.to} className="lm-monitoring__again">
                <line x1={scaled.x(s.to)} x2={scaled.x(s.to)} y1={y(way.spent && !way.spent.budget_usd ? (s.ahead.at(-1)?.used ?? 1) : way.spent ? 1 : 0)} y2={base} />
                <circle cx={scaled.x(s.to)} cy={y(0)} r="3.6" />
              </g>
            ))}
      </g>
      {last && !unused ? (
        <g className="lm-monitoring__here">
          <circle cx={px(axis.now)} cy={y(last.used)} r="8" />
          <circle cx={px(axis.now)} cy={y(last.used)} r="3.4" />
        </g>
      ) : null}
    </g>
  );
});
