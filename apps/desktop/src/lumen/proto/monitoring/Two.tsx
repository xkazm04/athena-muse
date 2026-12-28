// Lanes (ADR NEXT-sp): she stands at now, on the line, and time runs under her. Behind her lies what was used of every
// limit, before her where that leads: a hill that rises until the limit starts again, and where it would be full too
// soon the time without room is hatched. One axis for all of them, so a week of one can be held against another's.

import { type CSSProperties, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { UsageOn, UsageWay } from "../../../lib/contract";
import { firstOf, hereOn, monthOf, shareOf, timeOf } from "../../around/model";
import { limitName, nameOf, whenWord } from "../../around/words";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { frameOf, poseFor } from "../../home/poses";
import { andList, dateFormat } from "../../locale/format";
import { t } from "../../locale/t";
import { useSeated } from "../Switch";
import { HillShape, Patterns } from "./Chart";
import { axisOf, BESIDE, limitFor, marksOf, namedOf, SCALES, type ScaleKey, standAt, TALL } from "./lanes";
import { lit, monthSpan, type Span, sourceOf, spansOf } from "./model";
import { Door, Foot, type FaceProps, HeadLine, Monitoring, useGoing, useHeight, useWindow, WayMark } from "./parts";
import { loadReadings, reaches, readingsOf, useWatch } from "./store";
import { useViews } from "./view";
import { figureOf, resetWord, sayWay, shareWord, spanWord } from "./words";

/** A lane is no higher than this, however few there are, and as many stand there as are not lower than that. */
const MOST = 190;
const LEAST = 23;
/** Lower than this it says everything in one line. */
const TWO_LINES = 42;
/** The line may rise to this share of the window before a lane has to wait behind "more". */
const HIGHEST = 0.24;
/** Under the line the calls have so much room, px, with their words and without them (those stand beside the days
 *  where every lane is one line); under the last lane the days have so much. */
const CALLS = { said: 32, marks: 14 };
const DAYS = 32;
/** What a lane has to say is never cut: its words take as much of the window as they need, up to this share. */
const NAMES = { least: 0.28, most: 0.5 };
/** What is to come has at least this share of it. */
const AHEAD = 0.08;

/** Where she stands: over now, and as high as the line. */
const usePlace = create<{ x: number; ly: number } | null>(() => null);

export default function Two() {
  const deep = useViews((s) => s.stack.length > 0);
  return <Monitoring name="lanes" Face={Lanes} seat={deep ? null : <Her />} />;
}

/** While a whole view is open she looks through her window in the corner, as on every other page. */
function Her() {
  useSeated();
  const { w, h } = useWindow();
  const at = usePlace();
  const stand = useMemo(() => (at ? standAt(at.x, at.ly, w, h) : poseFor("far", w, h)), [at, w, h]);
  return <Seat id="home" stand={stand} />;
}

function Lanes({ across, now, w, h, grown, bottom: foot, mirror }: FaceProps) {
  const [scale, setScale] = useState<ScaleKey>("week");
  const [first, setFirst] = useState(0);
  const id = useId().replace(/[^\w-]/g, "");
  const ledger = useWatch((s) => s.ledger);
  const list = useRef<HTMLUListElement>(null);
  const [need, setNeed] = useState(0);
  const [saying, setSaying] = useState(0);
  const { bar } = frameOf(h);
  const edge = Math.max(28, w * 0.05);
  const all = across.ways;
  const bottom = foot - DAYS * grown;
  // the line lies as at Home; where that leaves too little for the lanes it rises, but never into what is said over it
  const lowest = bottom - (CALLS.marks + all.length * LEAST) * grown;
  const ly = Math.round(Math.max(bar + saying + 26, h * HIGHEST, Math.min(poseFor("far", w, h).ly, lowest))) + 0.5;
  const tight = Math.min(MOST, (bottom - ly - CALLS.said * grown) / all.length) < TWO_LINES * grown;
  const top = ly + (tight ? CALLS.marks : CALLS.said) * grown;
  const fits = Math.max(1, Math.floor((bottom - top) / (LEAST * grown) + 0.02));
  const shown = all.length > fits ? all.slice(first, first + fits) : all;
  const high = Math.min(MOST, (bottom - top) / Math.max(1, shown.length));
  const under = top + high * shown.length + 6;
  // as at Home the names stand behind the end of their lanes, so what was used has half the window
  const names = Math.max(300, w * NAMES.least, Math.min(need, w * NAMES.most));
  const right = w - edge - names - 26;
  const axis = axisOf(scale, now, edge, Math.min(w / 2, right - w * AHEAD), right);
  const x = mirror ? w - axis.now : axis.now;
  useLayoutEffect(() => usePlace.setState({ x, ly }, true), [x, ly]);
  useLayoutEffect(() => {
    let widest = 0;
    for (const row of list.current?.querySelectorAll<HTMLElement>(".lm-pp-monitoring__lanename > span") ?? []) {
      row.style.inlineSize = "max-content";
      widest = Math.max(widest, row.offsetWidth);
      row.style.inlineSize = "";
    }
    setNeed(widest + 2);
  }, [shown, tight, scale, now, w, grown]);
  // her hair flies to the left, whichever way the page is read: what is said stands on the other side of her
  const beside = w - edge - x - ((ly - bar) / TALL) * BESIDE;

  const wanted = shown.flatMap((way) => {
    const [source, limit] = [sourceOf(way), limitFor(way, scale)];
    return source && limit ? [`${source}|${limit.id}|${limit.read_at}`] : [];
  });
  const asked = wanted.join();
  useEffect(() => {
    for (const a of asked ? asked.split(",") : []) {
      const [source, window] = a.split("|") as [string, string];
      void loadReadings(source, window);
    }
  }, [asked]);

  const px = (x: number) => (mirror ? w - x : x);
  const calls = useMemo(() => (ledger?.rows ?? []).map((r) => Date.parse(r.ts)).filter((at) => at > axis.from && at <= now), [ledger, axis.from, now]);
  const marks = marksOf(scale, axis);
  const day = scale === "day" ? dateFormat({ hour: "numeric" }) : dateFormat({ day: "numeric", month: "short" });
  const night = dateFormat({ weekday: "short" });

  return (
    <div className="lm-pp-monitoring__lanes" data-tight={tight ? "" : undefined} style={{ "--lm-ly": `${ly}px` } as CSSProperties}>
      <Says wide={beside} onHigh={setSaying}>
        <HeadLine across={across} now={now} />
      </Says>
      <i className="lm-pp-monitoring__line" aria-hidden="true" />
      <div className="lm-pp-monitoring__scale" role="group" aria-label={t("pp.monitoring.scale")} style={mirror ? { insetInlineEnd: edge - 10 } : { insetInlineStart: edge - 10 }}>
        {SCALES.map((s) => (
          <button key={s} type="button" className="lm-pp-monitoring__pick" aria-pressed={s === scale} onClick={() => setScale(s)}>
            {t(`pp.monitoring.scale.${s}`)}
          </button>
        ))}
      </div>

      <svg className="lm-pp-monitoring__time" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <Patterns id={id} />
        {marks.map((at) => (
          <line key={at} className="lm-pp-monitoring__daymark" x1={px(axis.x(at))} x2={px(axis.x(at))} y1={ly + 4} y2={top + high * shown.length} />
        ))}
        {/* what this computer did stands on the line, each call where it was */}
        <path className="lm-pp-monitoring__called-at" d={calls.map((at) => `M${px(axis.x(at)).toFixed(1)} ${ly + 2}v9`).join("")} />
        <line className="lm-pp-monitoring__nowline" x1={px(axis.now)} x2={px(axis.now)} y1={ly} y2={top + high * shown.length} />
        {shown.map((way, i) => (
          <Lane key={way.id} way={way} scale={scale} base={top + high * (i + 1) - high * 0.12} room={high * 0.78} axis={axis} px={px} now={now} id={id} />
        ))}
      </svg>

      {calls.length ? (
        <p className="lm-pp-monitoring__callsay" style={{ insetInlineEnd: edge, inlineSize: names, insetBlockStart: tight ? under : ly + 8 }}>
          {t("pp.monitoring.lanes.calls", { n: calls.length, when: spanWord(now - Math.max(axis.from, ledger && !reaches(ledger, axis.from) ? Math.min(...calls) : axis.from)) })}
        </p>
      ) : null}

      <ul ref={list} className="lm-pp-monitoring__lanelist" aria-label={t("pp.monitoring.ways")}>
        {shown.map((way, i) => {
          const limit = limitFor(way, scale);
          const share = way.kind === "plan" && way.state === "ok" && limit && limit !== firstOf(way) ? shareOf(limit) : null;
          // the figure is of the limit that is drawn, which is not always the one that ends first
          const { figure, of } = share ? { figure: shareWord(1 - share.used), of: t("pp.monitoring.left") } : figureOf(way, now);
          const on = way.on.filter((o) => o.online && o.in_use);
          return (
            <li key={way.id} data-room={way.room} data-lit={lit(way) ? "" : undefined} style={{ insetBlockStart: top + high * i, blockSize: high, "--lm-i": i } as CSSProperties}>
              <Door to={{ kind: "way", id: way.id }} door={`way:${way.id}`} className="lm-pp-monitoring__lane" label={t("pp.monitoring.open", { way: nameOf(way), how: sayWay(way, now) })}>
                <span className="lm-pp-monitoring__lanename" style={{ insetInlineEnd: edge, inlineSize: names }}>
                  <span>
                    <WayMark way={way} />
                    <b dir="auto">{nameOf(way)}</b>
                    {tight ? <Tells on={on} words={share ? tellOf(way, scale, now) : resetWord(way, now) || of} /> : null}
                    <em>
                      {figure} {tight ? null : <small>{of}</small>}
                    </em>
                  </span>
                  {tight ? null : (
                    <span>
                      <Tells on={on} words={tellOf(way, scale, now)} />
                    </span>
                  )}
                </span>
              </Door>
            </li>
          );
        })}
      </ul>

      <ol className="lm-pp-monitoring__days" aria-hidden="true" style={{ insetBlockStart: under }}>
        {namedOf(scale, axis).map((at) => {
          const x = axis.x(at);
          return Math.abs(x - axis.now) > 52 && x > axis.left + 20 && x < axis.right - 24 ? (
            <li key={at} style={{ insetInlineStart: x }}>
              {(scale === "day" && new Date(at).getHours() === 0 ? night : day).format(at)}
            </li>
          ) : null;
        })}
        <li data-now="" style={{ insetInlineStart: axis.now }}>
          {t("pp.monitoring.chart.now")}
        </li>
      </ol>
      {all.length > shown.length ? (
        <button type="button" className="lm-pp-monitoring__link lm-pp-monitoring__turn" style={{ insetInlineEnd: edge, insetBlockStart: under - 4 }} onClick={() => setFirst(first + fits >= all.length ? 0 : first + fits)}>
          {t("pp.monitoring.more", { n: all.length - shown.length })}
        </button>
      ) : null}
      <Busy at={axis.now} y={ly} />
      <Foot across={across} now={now} />
    </div>
  );
}

/** Which computers use it now, and where it leads. */
function Tells({ on, words }: { on: UsageOn[]; words: string }) {
  return (
    <>
      {on.length ? (
        <strong>
          <i className="lm-pp-monitoring__dot" data-lit="" />
          <bdi>{andList(on.map((o) => o.name))}</bdi>
        </strong>
      ) : null}
      <span className="lm-pp-monitoring__lanetell">{words}</span>
    </>
  );
}

/** What runs now, at now. */
function Busy({ at, y }: { at: number; y: number }) {
  const going = useGoing();
  return going ? (
    <p className="lm-pp-monitoring__goes" style={{ insetInlineStart: at + 14, insetBlockStart: y + 6 }}>
      {going}
    </p>
  ) : null;
}

/** What is said over the line, in the room beside her. She steps back behind it, if a word still reaches her. */
function Says({ wide, onHigh, children }: { wide: number; onHigh(px: number): void; children: React.ReactNode }) {
  const ref = useHeight(onHigh);
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  const { w, h } = useWindow();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !her || !there) return;
    const { left, top, right, bottom } = el.getBoundingClientRect();
    if (right > left) her.words({ left, top, right, bottom });
    return () => her.words(null);
  }, [ref, her, there, w, h, wide, children]);
  return (
    <div ref={ref} className="lm-pp-monitoring__lanesay" style={{ inlineSize: wide }}>
      {children}
    </div>
  );
}

/** Where a lane leads, in words. */
function tellOf(way: UsageWay, scale: ScaleKey, now: number): string {
  if (way.kind === "local") return t("pp.monitoring.chart.local");
  if (way.spent) {
    if (way.spent.budget_usd === undefined) return t("pp.monitoring.lanes.nobudget");
    return t(way.room === "out" ? "pp.monitoring.lanes.out.key" : "pp.monitoring.chart.again", { when: whenWord(monthOf(way.spent.month).to, now) });
  }
  const limit = limitFor(way, scale);
  const reset = timeOf(limit?.resets_at);
  if (way.engine === "muse_code") return t("pp.monitoring.chart.untold");
  if (!limit || limit.used_pct === undefined || reset === null || way.state !== "ok") return t(way.state === "signed_out" ? "pp.monitoring.lanes.signed_out" : "pp.monitoring.lanes.unread");
  if (way.room === "out" && limit === firstOf(way)) return t("pp.monitoring.lanes.out", { time: spanWord(reset - now), when: whenWord(reset, now) });
  const full = timeOf(limit.run_out_at);
  if (full !== null && full < reset) return t("pp.monitoring.lanes.low", { when: whenWord(full, now), time: spanWord(reset - full) });
  return way.windows.length > 1 ? t("pp.monitoring.lanes.again.of", { name: limitName(limit), when: whenWord(reset, now) }) : t("pp.monitoring.chart.again", { when: whenWord(reset, now) });
}

interface LaneProps {
  way: UsageWay;
  scale: ScaleKey;
  base: number;
  room: number;
  axis: ReturnType<typeof axisOf>;
  px(x: number): number;
  now: number;
  id: string;
}

function Lane({ way, scale, base, room, axis, px, now, id }: LaneProps) {
  const { readings, ledger } = useWatch();
  const limit = limitFor(way, scale);
  const known = readingsOf(readings, sourceOf(way), limit?.id);
  const spans = useMemo<Span[]>(() => {
    if (way.kind === "key") {
      const { from } = monthOf(way.spent!.month);
      const calls = ledger && hereOn(way) && reaches(ledger, from) ? ledger.rows.filter((r) => r.engine === way.engine && Date.parse(r.ts) >= from).map((r) => ({ at: Date.parse(r.ts), usd: r.cost_usd ?? 0 })).reverse() : null;
      const span = monthSpan(way, calls, now);
      return span ? [span] : [];
    }
    return limit ? spansOf(limit, known ?? [], now) : [];
  }, [way, limit, known, ledger, now]);
  // beyond the ends of the axis a hill goes on, and is cut there
  const scaled = { x: (at: number) => px(axis.now + (at - now) * axis.per), y: (used: number) => base - used * room };
  const seen = spans.filter((s) => s.to > axis.from && s.from < axis.to);
  const running = spans.find((s) => s.now);
  const last = running?.read[running.read.length - 1];
  const without = !running ? null : way.room === "out" && (way.kind === "key" || limit === firstOf(way)) ? now : running.full;
  const [a, b] = [px(axis.left), px(axis.right)].sort((p, q) => p - q) as [number, number];
  return (
    <g data-room={way.room} className="lm-pp-monitoring__laneart">
      <clipPath id={`${id}-${way.id.replace(/[^\w-]/g, "")}`}>
        <rect x={a} width={b - a} y={base - room - 14} height={room + 20} />
      </clipPath>
      <line className="lm-pp-monitoring__ground" x1={a} x2={b} y1={base} y2={base} data-dots={spans.length ? undefined : ""} />
      <g clipPath={`url(#${id}-${way.id.replace(/[^\w-]/g, "")})`}>
        {seen.map((s) => (
          <HillShape key={s.to} span={s} scale={scaled} id={id} />
        ))}
        {running && without !== null ? <rect x={Math.min(scaled.x(without), scaled.x(running.to))} width={Math.max(2, Math.abs(scaled.x(running.to) - scaled.x(without)))} y={base - room} height={room} fill={`url(#${id}-gap)`} /> : null}
        {seen.map((s) => (
          <g key={s.to} className="lm-pp-monitoring__again">
            <line x1={scaled.x(s.to)} x2={scaled.x(s.to)} y1={base - room} y2={base} />
            <circle cx={scaled.x(s.to)} cy={base} r="3.6" />
          </g>
        ))}
      </g>
      {last ? (
        <g className="lm-pp-monitoring__here">
          <circle cx={px(axis.now)} cy={scaled.y(last.used)} r="8" />
          <circle cx={px(axis.now)} cy={scaled.y(last.used)} r="3.4" />
        </g>
      ) : null}
    </g>
  );
}
