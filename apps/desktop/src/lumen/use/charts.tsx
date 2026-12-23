// The workspace's charts, drawn in SVG at the size they are given (no library, no scaling): a reading
// over time, a distribution's bins, a range's spread, a pipeline's stages and what being wrong costs.
// Text in a chart is set in CSS pixels through the type tokens, so it never reads under 12 px. A time or
// number axis is data and keeps its direction under Arabic (`dir="ltr"`); a list of stages or of ways of
// being wrong is not, and mirrors with the page. Every mark that stands for a figure can be pointed at
// (`data-ref`) and says itself in its tooltip.

import type { BinCount, RangeValue, SeriesPoint, SideCost, StageCount } from "../../lib/contract";
import { t } from "../locale/t";
import { Fragment, type CSSProperties } from "react";
import { FitList } from "./fit";

/** The longest label's length in characters, so every row's bar starts at one line (at most 45%). */
const longest = (rows: { label: string }[]) => Math.max(4, ...rows.map((r) => r.label.length)) + 1;
import { compact, day, figure, num } from "./format";

export interface Box {
  w: number;
  h: number;
}

const PAD = { x: 6, top: 8, bottom: 6 };

/** A reading over time, oldest to newest: an area, its line and the last reading marked. `axis` adds the
 *  first and last days and the lowest and highest readings, and marks every reading. */
export function Line({ points, unit, word, size, axis = false, name }: { points: SeriesPoint[]; unit?: string; word?: string; size: Box; axis?: boolean; name: string }) {
  const w = Math.max(40, size.w);
  const h = Math.max(28, size.h);
  const left = axis ? 44 : PAD.x;
  const bottom = axis ? 22 : PAD.bottom;
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const span = hi - lo || Math.abs(hi) || 1;
  const x = (i: number) => left + (points.length > 1 ? (i / (points.length - 1)) * (w - left - PAD.x) : (w - left - PAD.x) / 2);
  const y = (v: number) => PAD.top + (1 - (v - lo) / span) * (h - PAD.top - bottom);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const area = `${d}L${x(points.length - 1).toFixed(1)},${h - bottom}L${x(0).toFixed(1)},${h - bottom}Z`;
  const last = points[points.length - 1];
  const say = (p: SeriesPoint) => t("use.chart.point", { name, when: day(p.t), value: figure(p.v, unit, word) });
  return (
    <svg className="lm-u-chart lm-u-trend" direction="ltr" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("use.chart.line", { name, n: points.length })}>
      {axis ? (
        <>
          <line className="lm-u-grid" x1={left} x2={w - PAD.x} y1={y(hi)} y2={y(hi)} />
          <line className="lm-u-grid" x1={left} x2={w - PAD.x} y1={y(lo)} y2={y(lo)} />
          <text className="lm-u-ax" x={left - 6} y={y(hi) + 4} textAnchor="end">
            {compact(hi)}
          </text>
          <text className="lm-u-ax" x={left - 6} y={y(lo) + 4} textAnchor="end">
            {compact(lo)}
          </text>
          <text className="lm-u-ax" x={left} y={h - 4} textAnchor="start">
            {day(points[0]?.t)}
          </text>
          <text className="lm-u-ax" x={w - PAD.x} y={h - 4} textAnchor="end">
            {day(last?.t)}
          </text>
        </>
      ) : null}
      <path className="lm-u-area" d={area} />
      <path className="lm-u-stroke" d={d} />
      {axis
        ? points.map((p, i) => (
            <circle key={`${p.t}-${i}`} className="lm-u-pt" cx={x(i)} cy={y(p.v)} r={3.5} data-ref={say(p)}>
              <title>{say(p)}</title>
            </circle>
          ))
        : null}
      {last ? (
        <circle className="lm-u-last" cx={x(points.length - 1)} cy={y(last.v)} r={3.5} data-ref={say(last)}>
          <title>{say(last)}</title>
        </circle>
      ) : null}
    </svg>
  );
}

/** A distribution's bins as bars, lowest to highest; `axis` labels each bin's lower bound. */
export function Bins({ bins, unit, word, size, axis = false, name }: { bins: BinCount[]; unit?: string; word?: string; size: Box; axis?: boolean; name: string }) {
  const w = Math.max(40, size.w);
  const h = Math.max(28, size.h);
  const bottom = axis ? 22 : 2;
  const top = axis ? 18 : 4;
  const max = Math.max(1, ...bins.map((b) => b.count));
  const peak = bins.findIndex((b) => b.count === max);
  const gap = bins.length > 6 ? 3 : 5;
  const bw = (w - gap * (bins.length - 1)) / bins.length;
  const say = (b: BinCount) => t("use.chart.bin", { name, low: figure(b.low, unit, word), high: figure(b.high, unit, word), n: b.count });
  return (
    <svg className="lm-u-chart lm-u-bins" direction="ltr" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("use.chart.bins", { name, n: bins.length })}>
      {bins.map((b, i) => {
        const bh = (b.count / max) * (h - top - bottom);
        const x = i * (bw + gap);
        return (
          <g key={i} data-ref={say(b)}>
            <title>{say(b)}</title>
            <rect className="lm-u-bar" data-peak={i === peak ? "" : undefined} x={x} y={h - bottom - bh} width={Math.max(1, bw)} height={Math.max(b.count ? 2 : 0, bh)} rx={3} />
            {axis ? (
              <>
                <text className="lm-u-ax lm-u-ax--n" x={x + bw / 2} y={h - bottom - bh - 5} textAnchor="middle">
                  {num(b.count)}
                </text>
                {bw > 34 ? (
                  <text className="lm-u-ax" x={x + bw / 2} y={h - 5} textAnchor="middle">
                    {compact(b.low)}
                  </text>
                ) : null}
              </>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** A range: the lowest and highest readings as a line, the middle half as a box, the median marked.
 *  `dots` places each reading on it (L1). */
export function Spread({ range, unit, word, size, dots, name }: { range: RangeValue; unit?: string; word?: string; size: Box; dots?: number[]; name: string }) {
  const w = Math.max(60, size.w);
  const h = Math.max(30, Math.min(size.h, 90));
  const pad = 8;
  const span = range.high - range.low || 1;
  const x = (v: number) => pad + ((v - range.low) / span) * (w - 2 * pad);
  const mid = h / 2;
  const say = (k: "low" | "median" | "high", v: number) => t(`use.range.${k}`, { value: figure(v, unit, word) });
  return (
    <svg className="lm-u-chart lm-u-spread" direction="ltr" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("use.chart.range", { name })}>
      <line className="lm-u-whisker" x1={x(range.low)} x2={x(range.high)} y1={mid} y2={mid} />
      {typeof range.q1 === "number" && typeof range.q3 === "number" ? (
        <rect className="lm-u-box" x={x(range.q1)} y={mid - 9} width={Math.max(2, x(range.q3) - x(range.q1))} height={18} rx={5}>
          <title>{t("use.range.middle", { low: figure(range.q1, unit, word), high: figure(range.q3, unit, word) })}</title>
        </rect>
      ) : null}
      {dots?.map((v, i) => <circle key={i} className="lm-u-dot" cx={x(v)} cy={mid} r={2.5} />)}
      <line className="lm-u-end" x1={x(range.low)} x2={x(range.low)} y1={mid - 7} y2={mid + 7} data-ref={say("low", range.low)}>
        <title>{say("low", range.low)}</title>
      </line>
      <line className="lm-u-end" x1={x(range.high)} x2={x(range.high)} y1={mid - 7} y2={mid + 7} data-ref={say("high", range.high)}>
        <title>{say("high", range.high)}</title>
      </line>
      <circle className="lm-u-median" cx={x(range.median)} cy={mid} r={5} data-ref={say("median", range.median)}>
        <title>{say("median", range.median)}</title>
      </circle>
    </svg>
  );
}

/** A pipeline's stages in order, each a bar as long as its share of the largest. Words, not data, set
 *  its direction: it mirrors under Arabic. */
export function Stages({ stages, onOpen, name }: { stages: StageCount[]; onOpen?: (i: number) => void; name: string }) {
  const max = Math.max(1, ...stages.map((s) => s.count));
  return (
    <FitList className="lm-u-fit lm-u-stages" label={name} style={{ "--lm-u-l": longest(stages) } as CSSProperties}>
      {stages.map((s, i) => {
        const say = t("use.stage.say", { label: s.label, n: s.count });
        const bar = (
          <>
            <span className="lm-u-bars__l" data-whole="">
              {s.label}
            </span>
            <span className="lm-u-bars__bar" aria-hidden="true">
              <i style={{ inlineSize: `${Math.max(s.count ? 4 : 0, (s.count / max) * 100)}%` }} />
            </span>
            <b className="lm-u-bars__n">{num(s.count)}</b>
          </>
        );
        return (
          <div key={`${s.label}-${i}`} role="listitem" className="lm-u-bars__item" title={say} data-ref={say}>
            {onOpen ? (
              <button type="button" className="lm-u-bars__row" onClick={() => onOpen(i)}>
                {bar}
              </button>
            ) : (
              <span className="lm-u-bars__row">{bar}</span>
            )}
          </div>
        );
      })}
    </FitList>
  );
}

/** The ways that carry a figure, by its unit: the unit most of them are in first, the first one's when
 *  as many are in another. Two units are never compared or added. */
export function byUnit(sides: SideCost[]): { unit: string; sides: SideCost[] }[] {
  const groups = new Map<string, SideCost[]>();
  for (const s of sides) {
    if (typeof s.cost !== "number") continue;
    const held = groups.get(s.unit ?? "");
    if (held) held.push(s);
    else groups.set(s.unit ?? "", [s]);
  }
  return [...groups].map(([unit, of]) => ({ unit, sides: of })).sort((a, b) => b.sides.length - a.sides.length);
}

/** What being wrong costs, one row per way: the figures at stake added up, or how many records it read
 *  where they carry no figure ("nothing at stake recorded", never "nothing lost"). */
export function Costs({ sides, name, onOpen }: { sides: SideCost[]; name: string; onOpen?: (i: number) => void }) {
  const [main, ...others] = byUnit(sides);
  // the ways in the main unit and those with no figure, then each other unit's apart, on its own scale
  const apart = new Set(others.flatMap((g) => g.sides));
  const groups = [{ unit: main?.unit ?? "", sides: sides.filter((s) => !apart.has(s)) }, ...others];
  const rows = groups.flatMap((g, gi) => {
    const max = Math.max(1, ...g.sides.map((s) => s.cost ?? 0));
    return g.sides.map((s, at) => ({ s, i: sides.indexOf(s), max, head: gi > 0 && at === 0 ? g.unit : null }));
  });
  return (
    <FitList className="lm-u-fit lm-u-costs" label={name} style={{ "--lm-u-l": longest(sides) } as CSSProperties}>
      {rows.map(({ s, i, max, head }) => {
        const at = typeof s.cost === "number" ? figure(s.cost, s.unit) : null;
        const say = at ? t("use.cost.say", { label: s.label, cost: at, n: s.count }) : t("use.cost.none", { label: s.label, n: s.count });
        const row = (
          <>
            <span className="lm-u-bars__l" data-whole="">
              {s.label}
            </span>
            <span className="lm-u-bars__bar" aria-hidden="true">
              <i style={{ inlineSize: `${typeof s.cost === "number" ? Math.max(4, (s.cost / max) * 100) : 0}%` }} />
            </span>
            <b className="lm-u-bars__n" data-none={at ? undefined : ""}>
              {at ?? t("use.cost.nothing")}
            </b>
          </>
        );
        const item = (
          <div key={`${s.label}-${i}`} role="listitem" className="lm-u-bars__item" title={say} data-ref={say}>
            {onOpen ? (
              <button type="button" className="lm-u-bars__row" onClick={() => onOpen(i)}>
                {row}
              </button>
            ) : (
              <span className="lm-u-bars__row">{row}</span>
            )}
          </div>
        );
        if (head === null) return item;
        return (
          <Fragment key={`${head}-${i}`}>
            <div role="listitem" className="lm-u-quiet">
              {head ? t("use.cost.apart", { unit: head }) : t("use.cost.noUnit")}
            </div>
            {item}
          </Fragment>
        );
      })}
    </FitList>
  );
}
