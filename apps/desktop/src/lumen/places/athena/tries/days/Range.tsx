// The days as a range (ADR 0228): time goes along the page, and each project is a ridge in it, as high as what she did for it.
// Two years stand on one page, so what had her when, and what was let lie, is seen without a word. A press opens the day.

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { AloneDay } from "../../../../../lib/contract";
import { andList, dateFormat } from "../../../../locale/format";
import { t, useLocale } from "../../../../locale/t";
import { goTo, usePlaces, Waiting } from "../../kit";
import { dayAfter, daysBetween, noonOf } from "../../model";
import { useOpenDay } from "../../open";
import { OneDay } from "../../OneDay";
import { type At, curve, hills, weekOf } from "../../scenes/draw";
import { useBox } from "../../scenes/Scenes";
import { readBackTo, useAthena } from "../../store";
import { stretch } from "../../words";
import { useFound } from "./Found";

/** How far back one looks, in days, and how many of them are one step of a ridge. `all`: to the first day there is. */
const SPANS = { season: { days: 91, step: 1 }, year: { days: 364, step: 7 }, all: { days: 728, step: 7 } } as const;
type Span = keyof typeof SPANS;
/** Over the first one there is room for a hill, in ridges. */
const LEAD = 2.1;
/** Three years at most are one picture. */
const MOST = 1092;
/** Between two ridges, in px at standard letters, and how far one may stand over the one behind it. */
const ROW = { least: 29, most: 74 };
const OVER = 2.3;

interface Ridge {
  space: string;
  did: number[];
  waits: number[];
  sum: number;
  last: number;
  /** The day of each step on which she did most for it. */
  day: string[];
  /** How many projects this one stands for, when there is no room for each. */
  rest?: number;
}
/** What she did, project by project, in steps of so many days up to today; the one she was at last comes last, in front. */
export function ridgesOf(sums: readonly AloneDay[], from: string, steps: number, step: number): Ridge[] {
  const all = new Map<string, Ridge & { most: number[] }>();
  for (const { day, projects } of sums) {
    const at = Math.floor(daysBetween(from, day) / step);
    if (at < 0 || at >= steps) continue;
    for (const { space_id: space = "", ok = 0, waiting = 0, failed = 0, unknown = 0 } of projects) {
      let one = all.get(space);
      if (!one) all.set(space, (one = { space, did: Array(steps).fill(0), waits: [], sum: 0, last: 0, day: Array(steps).fill(""), most: Array(steps).fill(0) }));
      const n = ok + waiting + failed + unknown;
      one.did[at]! += n;
      one.sum += n;
      one.last = Math.max(one.last, at);
      if (waiting && !one.waits.includes(at)) one.waits.push(at);
      if (n > one.most[at]!) [one.most[at], one.day[at]] = [n, day];
    }
  }
  return [...all.values()].filter((r) => r.sum).sort((a, b) => a.last - b.last || a.sum - b.sum);
}

/** As many as there is room for: the ones she did most for, in the order they had, and behind them one for all the others. */
export function fitted(all: readonly Ridge[], rows: number): readonly Ridge[] {
  if (all.length <= rows) return all;
  const kept = new Set([...all].sort((a, b) => b.sum - a.sum).slice(0, rows - 1));
  const others = all.filter((r) => !kept.has(r));
  const steps = all[0]!.did.length;
  const did = Array.from({ length: steps }, (_, s) => others.reduce((n, r) => n + r.did[s]!, 0));
  // of a step it opens the day of the one with most
  const day = Array.from({ length: steps }, (_, s) => others.reduce((a, b) => (b.did[s]! > a.did[s]! ? b : a)).day[s]!);
  const rest: Ridge = { space: "rest", did, day, waits: [...new Set(others.flatMap((r) => r.waits))], sum: did.reduce((a, b) => a + b, 0), last: Math.max(...others.map((r) => r.last)), rest: others.length };
  return [rest, ...all.filter((r) => kept.has(r))];
}

export function Range() {
  const { now, today, given, turn, onDay } = useOpenDay({ rows: 0 });
  const [chosen, setSpan] = useState<Span | null>(null);
  const { field, hits } = useFound();
  const [pages, sums, facts] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts)];
  const oldest = sums.data?.rows.at(-1)?.day ?? today;
  // a life of a few weeks is not a line at the end of a year
  const span = chosen ?? (sums.data && !sums.data.more && daysBetween(oldest, today) < SPANS.season.days ? "season" : "year");
  const { step } = SPANS[span];
  const long = span === "all" ? Math.min(MOST, Math.max(SPANS.year.days, Math.ceil((daysBetween(oldest, today) + 1) / 7) * 7)) : SPANS[span].days;
  // a step of a week is a week of the calendar, today's being the last
  const end = step === 7 ? dayAfter(weekOf(today), 6) : today;
  const from = dayAfter(end, 1 - long);
  useEffect(() => void readBackTo(span === "all" ? dayAfter(today, -MOST) : from), [span, from, today, pages, sums, facts]);
  const steps = Math.ceil(long / step);
  const ridges = useMemo(() => ridgesOf(sums.data?.rows ?? [], from, steps, step), [sums.data, from, steps, step]);
  const wrote = useMemo(() => (pages.data?.rows ?? []).filter((p) => p.day >= from).map((p) => p.day), [pages.data, from]);
  return (
    <div className="lm-ath-boards" data-of="range" data-open={given ? "" : undefined}>
      <section className="lm-ath-board lm-ath-range" aria-label={t("athena.days")}>
        <header>
          <div role="group" className="lm-ath-spans" aria-label={t("athena.range.span")}>
            {(Object.keys(SPANS) as Span[]).map((s) => (
              <button key={s} type="button" aria-pressed={span === s} onClick={() => setSpan(s)}>
                {t(`athena.range.${s}`)}
              </button>
            ))}
          </div>
          {field}
        </header>
        {hits ?? (sums.data ? ridges.length ? <Ridges ridges={ridges} wrote={wrote} from={from} steps={steps} step={step} now={now} today={today} open={given} onDay={onDay} /> : <p className="lm-ath-quiet">{t("athena.days.none")}</p> : <Waiting part={sums} />)}
      </section>
      {given ? (
        <section className="lm-ath-board">
          <OneDay key={given} day={given} today={today} now={now} turn={turn} onDay={onDay} onClose={() => goTo({ in: "days" })} />
        </section>
      ) : null}
    </div>
  );
}

interface RidgesProps {
  ridges: readonly Ridge[];
  wrote: readonly string[];
  from: string;
  steps: number;
  step: number;
  now: number;
  today: string;
  open: string | null;
  onDay: (key: string) => void;
}
function Ridges({ ridges: all, wrote, from, steps, step, now, today, open, onDay }: RidgesProps) {
  const places = usePlaces();
  const mirror = useLocale() === "ar";
  const nameOf = ({ space: id, rest }: Ridge) => (rest ? t("athena.days.others", { n: rest }) : id ? (places.find((p) => p.id === id)?.name ?? t("athena.days.gone")) : t("athena.days.us"));
  const field = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(field, { w: 1000, h: 520 });
  const [at, setAt] = useState<{ row: number; step: number } | null>(null);
  const ridges = useMemo(() => fitted(all, Math.max(4, Math.floor((h - 6) / ROW.least - LEAD + 1))), [all, h]);
  const row = Math.max(ROW.least, Math.min(ROW.most, (h - 6) / (ridges.length + LEAD - 1)));
  const high = row * (ridges.length + LEAD - 1) + 4;
  const x = (s: number) => (w * (s + 0.5)) / steps;
  const drawn = useMemo(() => {
    const soften = ridges.map((r) => hills(r.did, step === 1 ? 1.5 : 0.7));
    // all the others together do not make the ones with a name small
    const most = Math.max(1, ...soften.filter((_, i) => !ridges[i]!.rest).flat());
    return ridges.map((r, i) => {
      const foot = row * (i + LEAD);
      const y = (v: number) => foot - row * OVER * Math.min(1, v / most) ** 0.75;
      const points = soften[i]!.map((v, s): At => [x(s), y(v)]);
      const line = curve([[0, points[0]![1]], ...points, [w, points.at(-1)![1]]]);
      return { line, body: `${line}V${foot}H0Z`, foot, waits: r.waits.map((s) => points[s]!), tops: points };
    });
  }, [ridges, row, w, steps, step]); // eslint-disable-line react-hooks/exhaustive-deps -- `x` is told by `w` and `steps`
  const place = (e: { clientX: number; clientY: number }) => {
    const box = field.current!.querySelector("svg")!.getBoundingClientRect();
    const across = mirror ? box.right - e.clientX : e.clientX - box.left;
    const s = Math.max(0, Math.min(steps - 1, Math.floor((across / box.width) * steps)));
    const down = e.clientY - box.top;
    // the one whose hill is under the hand: the nearest in front that reaches so high
    let near = drawn.length - 1;
    while (near >= 0 && !(down >= drawn[near]!.tops[s]![1] - 6 && down <= drawn[near]!.foot + row * 0.3)) near--;
    return { row: near < 0 ? Math.max(0, Math.min(ridges.length - 1, Math.round(down / row - LEAD))) : near, step: s };
  };
  /** The day a step leads to: the one with most for that project, or for any. */
  const dayAt = ({ row: r, step: s }: { row: number; step: number }): string => {
    const key = ridges[r]?.day[s] || [...ridges].reverse().find((one) => one.day[s])?.day[s] || dayAfter(from, s * step);
    return key > today ? today : key;
  };
  const months = useMemo(() => {
    const every = steps * step > 800 ? 3 : steps * step > 300 ? (w < 760 ? 2 : 1) : 1;
    const all: { key: string; at: number; words: string }[] = [];
    for (let d = new Date(noonOf(from)); ; ) {
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12);
      const day = daysBetween(from, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
      if (day >= steps * step) return all;
      if (day > steps * step * 0.95) continue; // its name would not fit
      if (d.getMonth() % every === 0) all.push({ key: `${d.getFullYear()}-${d.getMonth()}`, at: day / (steps * step), words: dateFormat(d.getMonth() ? { month: "short" } : { year: "numeric" }).format(d) });
    }
  }, [from, steps, step, w]);
  const held = open && open >= from ? Math.floor(daysBetween(from, open) / step) : null;
  const say = at ? `${step === 1 ? stretch(dayAfter(from, at.step), dayAfter(from, at.step), now) : stretch(dayAfter(from, at.step * 7), dayAfter(from, at.step * 7 + 6), now)}` : "";
  const did = at ? (ridges[at.row]?.did[at.step] ?? 0) : 0;
  const others = at ? [...ridges].reverse().filter((r) => r.did[at.step] && r !== ridges[at.row]).slice(0, 2).map(nameOf) : [];
  return (
    <>
      <div className="lm-ath-ridges">
        <ul style={{ blockSize: high }}>
          {ridges.map((r, i) => (
            <li key={r.space || "us"} style={{ insetBlockStart: drawn[i]!.foot }} data-on={at?.row === i || undefined} data-ref={nameOf(r)}>
              <button type="button" title={t("athena.range.last", { name: nameOf(r) })} onClick={() => onDay(r.day[r.last]!)} onFocus={(e) => e.target.matches(":focus-visible") && setAt({ row: i, step: r.last })} onBlur={() => setAt(null)}>
                <bdi>{nameOf(r)}</bdi>
              </button>
            </li>
          ))}
        </ul>
        <div ref={field} className="lm-ath-ridges__field" onPointerMove={(e) => setAt(place(e))} onPointerLeave={() => setAt(null)} onClick={(e) => onDay(dayAt(place(e)))}>
          <svg viewBox={`0 0 ${w} ${high}`} style={{ blockSize: high }} aria-hidden="true">
            {drawn.map((d, i) => (
              <g key={ridges[i]!.space || "us"} className="lm-ath-ridge" data-on={at?.row === i || undefined} style={{ "--lm-near": `${46 + (54 * (i + 1)) / drawn.length}%` } as CSSProperties}>
                <path className="lm-ath-ridge__body" d={d.body} />
                <path className="lm-ath-ridge__line" d={d.line} />
                {d.waits.map(([cx, cy], k) => (
                  <circle key={k} className="lm-ath-ridge__waits" cx={cx} cy={cy} r="4" />
                ))}
              </g>
            ))}
            {held !== null && held < steps ? <path className="lm-ath-ridges__held" d={`M${x(held).toFixed(1)} 0V${high}`} /> : null}
            {at ? <path className="lm-ath-ridges__at" d={`M${x(at.step).toFixed(1)} 0V${high}`} /> : null}
          </svg>
        </div>
      </div>
      <div className="lm-ath-axis" aria-hidden="true">
        <span>
          {wrote.map((day) => (
            <i key={day} style={{ insetInlineStart: `${((daysBetween(from, day) + 0.5) / (steps * step)) * 100}%` }} />
          ))}
          {months.map((m) => (
            <small key={m.key} style={{ insetInlineStart: `${m.at * 100}%` }}>
              {m.words}
            </small>
          ))}
        </span>
      </div>
      <p className="lm-ath-foot" aria-live="polite">
        {at ? (
          <>
            <b>{say}</b>
            <span>{[did ? t("athena.range.did", { name: nameOf(ridges[at.row]!), n: did }) : "", others.length ? t("athena.range.also", { names: andList(others) }) : ""].filter(Boolean).join(" · ") || t("athena.range.nothing")}</span>
          </>
        ) : (
          <>
            <span>
              <i className="lm-ath-mark" data-mark="page" />
              {t("athena.mark.page")}
            </span>
            <span>
              <i className="lm-ath-mark" data-mark="waiting" />
              {t("athena.mark.waiting")}
            </span>
          </>
        )}
      </p>
    </>
  );
}
