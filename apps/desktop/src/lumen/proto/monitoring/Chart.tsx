// How a limit was used, and where that leads (ADR NEXT-sp): its windows stand on the line as hills, each from nothing
// to what was used of it, and what is left over is the dark above them. What was read is drawn, what lies ahead is
// dotted (est.), and the time without room is hatched in the person's colour. The same as a list for who wants figures.

import { type PointerEvent, type RefObject, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { soonWord, whenWord } from "../../around/words";
import { dateFormat } from "../../locale/format";
import { t } from "../../locale/t";
import { hillOf, type Scale } from "./hill";
import { DAY, endOf, HOUR, type Span, usedAt } from "./model";
import { shareWord, spanWord } from "./words";

/** The size of a box, as it is laid out. */
export function useSize(ref: RefObject<HTMLElement>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref]);
  return size;
}

/** The lines the hills are made of, and the ones that say there is no room. */
export function Patterns({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={`${id}-was`} width="8" height="4.5" patternUnits="userSpaceOnUse">
        <path className="lm-pp-monitoring__p-was" d="M0 2.2h8" />
      </pattern>
      <pattern id={`${id}-now`} width="8" height="4.5" patternUnits="userSpaceOnUse">
        <path className="lm-pp-monitoring__p-now" d="M0 2.2h8" />
      </pattern>
      <pattern id={`${id}-ahead`} width="7" height="4.5" patternUnits="userSpaceOnUse">
        <path className="lm-pp-monitoring__p-ahead" d="M0 2.2h2" />
      </pattern>
      <pattern id={`${id}-gap`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path className="lm-pp-monitoring__p-gap" d="M0 3.5h7" />
      </pattern>
    </defs>
  );
}

/** One window of a limit. */
export function HillShape({ span, scale, id }: { span: Span; scale: Scale; id: string }) {
  const hill = hillOf(span, scale);
  return (
    <g className="lm-pp-monitoring__hill" data-now={span.now ? "" : undefined}>
      <path d={hill.body} fill={`url(#${id}-${span.now ? "now" : "was"})`} />
      {hill.aheadBody ? <path d={hill.aheadBody} fill={`url(#${id}-ahead)`} /> : null}
      {hill.unread ? <path className="lm-pp-monitoring__unread" d={hill.unread} /> : null}
      <path className="lm-pp-monitoring__crest" d={hill.crest} />
      {hill.ahead ? <path className="lm-pp-monitoring__ahead" d={hill.ahead} /> : null}
    </g>
  );
}

const TOP = 34;
/** What a label over a window that is over needs, px. */
const LABEL = 92;
/** How high what is said at now stands, px, and how far from the hill. */
const SAID = 74;
const OFF = 14;
/** Half as wide as what is said at now, px. */
const HALF = 66;
/** In the corner over the top the list is chosen, so much room it takes, px. */
const CORNER = 92;
/** How wide it is at most, px. */
const REACH = 190;

interface ChartProps {
  spans: Span[];
  now: number;
  mirror: boolean;
  /** What it is of, for who listens. */
  label: string;
  /** What the top is: all of a plan, or a budget. */
  top: string;
  /** The way has no room until it starts again. */
  out: boolean;
}

export function Chart(props: ChartProps) {
  const [list, setList] = useState(false);
  return (
    <div className="lm-pp-monitoring__chart">
      {list ? <List {...props} /> : <Drawn {...props} />}
      <button type="button" className="lm-pp-monitoring__link lm-pp-monitoring__as" aria-pressed={list} onClick={() => setList(!list)}>
        {t(list ? "pp.monitoring.chart.drawn" : "pp.monitoring.chart.list")}
      </button>
    </div>
  );
}

/** The days or hours written under the line, as many as have room. */
function ticksOf(from: number, to: number, w: number): { at: number; words: string }[] {
  const steps = [HOUR, 2 * HOUR, 6 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 28 * DAY];
  const step = steps.find((s) => ((to - from) / s) * 84 <= w) ?? 56 * DAY;
  const first = new Date(from);
  if (step >= DAY) first.setHours(0, 0, 0, 0);
  else first.setMinutes(0, 0, 0);
  const out: { at: number; words: string }[] = [];
  const format = step >= DAY ? dateFormat({ day: "numeric", month: "short" }) : dateFormat({ hour: "numeric" });
  for (let at = first.getTime() + step; at < to; at += step) out.push({ at, words: format.format(at) });
  return out;
}

function Drawn({ spans, now, mirror, label, top, out }: ChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(box);
  const id = useId().replace(/[^\w-]/g, "");
  const [over, setOver] = useState<number | null>(null);
  const [from, to] = [spans[0]?.from ?? 0, spans[spans.length - 1]?.to ?? 1];
  const scale = useMemo<Scale>(() => {
    const x = (at: number) => ((at - from) / (to - from)) * w;
    return { x: (at) => (mirror ? w - x(at) : x(at)), y: (used) => h - used * (h - TOP) };
  }, [from, to, w, h, mirror]);
  const running = spans.find((s) => s.now);
  const last = running?.read[running.read.length - 1];
  const without = !running ? null : out ? now : running.full;
  const ahead = running?.ahead[running.ahead.length - 1];
  const at = over === null ? null : usedAt(spans, over);
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setOver(from + (mirror ? 1 - part : part) * (to - from));
  };
  const start = (px: number) => (mirror ? w - px : px);
  // what is said at now: beside its point; near the end over it, and where there is no room for that, in one line
  // over the top
  const point = last ? start(scale.x(last.at)) : 0;
  // in a low picture both lines of it stand in one
  const low = h < TOP + SAID * 2;
  const tall = low || (without === null && !ahead) ? SAID * 0.6 : SAID;
  const near = last ? usedAt(spans, Math.min(running!.to, last.at + (HALF / w) * (to - from)))?.used ?? last.used : 0;
  const side = !last || point < w * 0.72 ? "start" : scale.y(near) - tall - OFF > TOP + 26 ? "over" : "top";
  const said = side === "start" ? point + OFF + 6 : side === "over" ? Math.min(w - HALF, point) : Math.min(w - CORNER, point - OFF);
  // beside its point it stands over what lies ahead of it, as far as it reaches
  const beyond = last && side === "start" && ahead ? usedAt(spans, Math.min(running!.to, last.at + (REACH / w) * (to - from))) : null;
  const high = !last || side === "top" ? 0 : Math.max(low ? TOP - 4 : TOP + 6, scale.y(beyond?.used ?? (side === "over" ? near : last.used)) - (side === "start" ? (beyond ? tall + 8 : tall / 2) : tall + OFF));
  return (
    <div ref={box} className="lm-pp-monitoring__plot" role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setOver(null)}>
      {w && h ? (
        <>
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <Patterns id={id} />
            <line className="lm-pp-monitoring__top" x1="0" x2={w} y1={TOP} y2={TOP} />
            {spans.map((s) => (
              <HillShape key={s.to} span={s} scale={scale} id={id} />
            ))}
            {running && without !== null ? (
              <rect className="lm-pp-monitoring__gap" x={Math.min(scale.x(without), scale.x(running.to))} y={TOP} width={Math.max(2, Math.abs(scale.x(running.to) - scale.x(without)))} height={h - TOP} fill={`url(#${id}-gap)`} />
            ) : null}
            {spans.map((s) => (
              <line key={s.to} className="lm-pp-monitoring__reset" x1={scale.x(s.to)} x2={scale.x(s.to)} y1={TOP} y2={h} />
            ))}
            {over !== null ? <line className="lm-pp-monitoring__hair" x1={scale.x(over)} x2={scale.x(over)} y1={TOP} y2={h} /> : null}
            {last ? (
              <g className="lm-pp-monitoring__here">
                <line x1={scale.x(last.at)} x2={scale.x(last.at)} y1={scale.y(last.used)} y2={h} />
                <circle cx={scale.x(last.at)} cy={scale.y(last.used)} r="11" />
                <circle cx={scale.x(last.at)} cy={scale.y(last.used)} r="4.2" />
              </g>
            ) : null}
          </svg>
          <span className="lm-pp-monitoring__toplabel">{top}</span>
          {spans.map((s) => {
            const end = endOf(s);
            const wide = Math.abs(scale.x(s.to) - scale.x(s.from));
            if (end === null || wide < LABEL) return null;
            return (
              <span key={s.to} className="lm-pp-monitoring__left" style={{ insetInlineStart: start((scale.x(s.from) + scale.x(s.to)) / 2), insetBlockStart: TOP + 8 }}>
                {t("pp.monitoring.chart.unused", { share: shareWord(1 - end) })}
              </span>
            );
          })}
          {last ? (
            <span className="lm-pp-monitoring__nowlabel" data-side={side} data-low={low ? "" : undefined} style={{ insetInlineStart: said, insetBlockStart: high }}>
              <b>{t("pp.monitoring.chart.used", { share: shareWord(last.used) })}</b>
              {running && without !== null ? <em>{!out ? t("pp.monitoring.chart.full", { when: whenWord(without, now) }) : t("pp.monitoring.chart.waits", { time: spanWord(running.to - without) })}</em> : null}
              {running && without === null && ahead ? <small>{t("pp.monitoring.chart.over", { share: shareWord(1 - ahead.used) })}</small> : null}
            </span>
          ) : null}
          <span className="lm-pp-monitoring__ticks" aria-hidden="true">
            {ticksOf(from, to, w).map((k) => {
              const px = start(scale.x(k.at));
              return px > 30 && px < w - 60 && (!last || Math.abs(scale.x(k.at) - scale.x(last.at)) > 62) ? (
                <time key={k.at} style={{ insetInlineStart: px }}>
                  {k.words}
                </time>
              ) : null;
            })}
            {last ? (
              <time data-now="" style={{ insetInlineStart: Math.min(w - 24, start(scale.x(last.at))) }}>
                {t("pp.monitoring.chart.now")}
              </time>
            ) : null}
          </span>
          {over !== null && at ? (
            <span className="lm-pp-monitoring__tip" data-end={start(scale.x(over)) > w / 2 ? "" : undefined} style={{ insetInlineStart: start(scale.x(over)), insetBlockStart: Math.max(TOP, scale.y(at.used) - 24) }}>
              <b>{t(at.est ? "pp.monitoring.chart.used.est" : "pp.monitoring.chart.used", { share: shareWord(at.used) })}</b>
              <span>{dateFormat({ weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(over)}</span>
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function List({ spans, now, label }: ChartProps) {
  const day = (at: number) => dateFormat({ weekday: "short", day: "numeric", month: "short", hour: "numeric" }).format(at);
  return (
    <div className="lm-pp-monitoring__list">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{t("pp.monitoring.chart.from")}</th>
            <th scope="col">{t("pp.monitoring.chart.until")}</th>
            <th scope="col">{t("pp.monitoring.chart.end")}</th>
          </tr>
        </thead>
        <tbody>
          {[...spans].reverse().map((s) => {
            const end = endOf(s);
            const last = s.read[s.read.length - 1];
            const ahead = s.ahead[s.ahead.length - 1];
            return (
              <tr key={s.to} data-now={s.now ? "" : undefined}>
                <td>{day(s.from)}</td>
                <td>{s.now ? soonWord(s.to, now) : day(s.to)}</td>
                <td>
                  {s.now && last
                    ? ahead
                      ? t("pp.monitoring.chart.end.est", { share: shareWord(ahead.used), used: shareWord(last.used) })
                      : t("pp.monitoring.chart.used", { share: shareWord(last.used) })
                    : end === null
                      ? t("pp.monitoring.chart.unread")
                      : shareWord(end)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

