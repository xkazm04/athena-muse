// How hard this computer works (ADR 0217): a day of its memory, its processors and the projects that worked, one over
// the other on one time, each against the limit it keeps to. Three pictures and not one: the limits lie close together,
// and projects are no percent. The same as a list by the hour. A gap is a gap.

import { memo, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import type { LoadPoint, LoadView } from "../../../lib/contract";
import { comma, dateFormat, lengthOf, numberFormat } from "../../locale/format";
import { said } from "../../locale/said";
import { t } from "../../locale/t";
import { Patterns, ticksOf, useSize } from "./Chart";
import { useMoment } from "./clock";
import { type Figure, followLoad, hoursOf, MINUTE, nowOf, pointAt, readLoad, stretches, sumOf, useLoad, waitedOf } from "./load";
import { DAY } from "./model";
import { Door } from "./parts";
import { Stepper } from "./sets";
import { useWatch } from "./store";
import { Back, Group } from "./Whole";
import { shareWord } from "./words";

const pct = (n: number) => shareWord(n / 100);
const NONE: readonly LoadPoint[] = [];

/** One line at the foot of Monitoring: how it stands now, and why nothing begins, when that is so. */
export function LoadLine() {
  useEffect(() => followLoad("lately"), []);
  const { view, how } = useLoad((s) => s.lately);
  const now = useMoment(MINUTE, view);
  if (how === "none" || (!view && how !== "failed")) return null;
  const held = how === "ready" && view?.held ? said(view.held, view.held_code) : "";
  const words = [t("monitoring.load.here"), held ? "" : nowWords(view, now)].filter(Boolean).join(": ");
  return (
    <Door to={{ kind: "load" }} door="load" className="lm-monitoring__link" data-yours={held ? "" : undefined}>
      {held || words}
    </Door>
  );
}

/** "memory 64%, processors 41%"; "" when the last minute is not known. */
function nowWords(view: LoadView | null, now: number): string {
  const last = view ? nowOf(view.points, now) : undefined;
  if (!last) return "";
  return [last.ram_pct === undefined ? "" : t("monitoring.load.ram.now", { share: pct(last.ram_pct) }), last.cpu_pct === undefined ? "" : t("monitoring.load.cpu.now", { share: pct(last.cpu_pct) })].filter(Boolean).join(comma());
}

export function Load({ mirror }: { mirror: boolean }) {
  useEffect(() => followLoad("day"), []);
  const { view, how } = useLoad((s) => s.day);
  const settings = useWatch((s) => s.settings);
  const seen = useRef(settings);
  useEffect(() => {
    // a limit set here is a line in the picture
    if (seen.current && settings !== seen.current) void readLoad();
    seen.current = settings;
  }, [settings]);
  const now = useMoment(MINUTE, view);
  const [list, setList] = useState(false);
  // the oldest it was asked for may lie before the day that is shown
  const points = useMemo(() => view?.points.filter((p) => Date.parse(p.at) > now - DAY) ?? NONE, [view, now]);
  const held = view?.held ? said(view.held, view.held_code) : "";
  const stands = nowWords(view, now);
  const state = !view ? "" : held || (stands ? t("monitoring.load.now", { what: stands }) : points.length ? t("monitoring.load.unread") : "");
  return (
    <article className="lm-monitoring__whole" data-kind="load" data-room={held ? "low" : undefined}>
      <header>
        <Back />
        <div className="lm-monitoring__name">
          <h2>{t("monitoring.load")}</h2>
          <p>{t("monitoring.load.day")}</p>
        </div>
        <p className="lm-monitoring__state" dir="auto">
          {state}
        </p>
      </header>
      <div className="lm-monitoring__course">
        {view && points.length ? (
          <div className="lm-monitoring__chart">
            {list ? <List points={points} now={now} /> : <Drawn view={view} points={points} now={now} mirror={mirror} />}
            <button type="button" className="lm-monitoring__link lm-monitoring__as" aria-pressed={list} onClick={() => setList(!list)}>
              {t(list ? "monitoring.chart.drawn" : "monitoring.chart.list")}
            </button>
          </div>
        ) : how === "failed" ? null : (
          <p className="lm-monitoring__none" role="status">
            {t(view ? "monitoring.load.none" : "monitoring.load.reading")}
          </p>
        )}
        {how === "failed" ? (
          <p className={view ? "lm-monitoring__note lm-monitoring__failed" : "lm-monitoring__none"} role="alert">
            {t(view ? "monitoring.load.old" : "monitoring.load.refused")}{" "}
            <button type="button" className="lm-monitoring__link" onClick={() => void readLoad()}>
              {t("monitoring.try")}
            </button>
          </p>
        ) : null}
      </div>
      <div className="lm-monitoring__groups">
        {view && points.length ? (
          <>
            <Works view={view} last={nowOf(view.points, now)} />
            <Went view={view} points={points} />
          </>
        ) : null}
        <Group title={t("monitoring.load.keeps")} note={t("monitoring.load.keeps.why")}>
          <Stepper of="room_ram_pct" says={t("monitoring.load.keeps.ram")} />
          <Stepper of="room_cpu_pct" says={t("monitoring.load.keeps.cpu")} />
          <Stepper of="runs_at_once" says={t("monitoring.load.keeps.runs")} />
        </Group>
      </div>
    </article>
  );
}

function Works({ view, last }: { view: LoadView; last: LoadPoint | undefined }) {
  return (
    <Group title={t("monitoring.load.works")} note={!last ? t("monitoring.load.unread") : undefined}>
      {last ? (
        <ul className="lm-monitoring__rows">
          <li>
            <b>{t("monitoring.load.projects", { n: last.runs })}</b>
            <span>{t("monitoring.load.at_once", { n: view.at_once })}</span>
          </li>
          <li>
            <b>{t("monitoring.load.agents", { n: last.agents })}</b>
            {last.agents && last.agents_mb !== undefined ? <span>{t("monitoring.load.agents.mb", { size: numberFormat({ style: "unit", unit: "gigabyte", maximumFractionDigits: 1 }).format(last.agents_mb / 1024) })}</span> : null}
          </li>
        </ul>
      ) : null}
    </Group>
  );
}

/** What a day of one figure came to, in a line. */
function dayWords(points: readonly LoadPoint[], of: "ram_pct" | "cpu_pct", limit: number): string {
  const { mean, most, over } = sumOf(points, of, limit);
  if (mean === null || most === null) return t("monitoring.load.unread.day");
  return [t("monitoring.load.sum", { mean: pct(mean), most: pct(most) }), over ? t("monitoring.load.over", { time: lengthOf(over) }) : ""].filter(Boolean).join(comma());
}

function Went({ view, points }: { view: LoadView; points: readonly LoadPoint[] }) {
  const waited = waitedOf(points);
  const most = sumOf(points, "runs").most ?? 0;
  // the picture and every sum here are of these minutes alone
  const missing = DAY / MINUTE - points.length > 30 ? t("monitoring.load.recorded", { time: lengthOf(points.length) }) : undefined;
  return (
    <Group title={t("monitoring.load.went")} note={missing}>
      <ul className="lm-monitoring__rows">
        <li>
          <b>{t("monitoring.load.ram")}</b>
          <span>{dayWords(points, "ram_pct", view.ram_limit)}</span>
        </li>
        <li>
          <b>{t("monitoring.load.cpu")}</b>
          <span>{dayWords(points, "cpu_pct", view.cpu_limit)}</span>
        </li>
        <li>
          <b>{t("monitoring.load.most", { n: most })}</b>
          <span>{waited ? t("monitoring.load.waited", { time: lengthOf(waited) }) : t("monitoring.load.waited.none")}</span>
        </li>
      </ul>
    </Group>
  );
}

// ---------- the picture ----------

/** Over each picture stands what it is, px; and the memory and the processors have so much of the rest. */
const NAME = 25;
const SHARES: readonly [Figure, number][] = [
  ["ram_pct", 0.39],
  ["cpu_pct", 0.39],
  ["runs", 0.22],
];

interface Lane {
  of: Figure;
  top: number;
  floor: number;
  /** What stands at the top of it. */
  whole: number;
  limit: number;
  name: string;
  limitWords: string;
}

function lanesOf(view: LoadView, points: readonly LoadPoint[], h: number): Lane[] {
  const room = Math.max(0, h - NAME * SHARES.length);
  let y = 0;
  return SHARES.map(([of, share]) => {
    const top = y + NAME;
    const floor = (y = top + room * share);
    if (of === "runs") return { of, top, floor, whole: Math.max(1, view.at_once, sumOf(points, "runs").most ?? 0), limit: view.at_once, name: t("monitoring.load.projects.name"), limitWords: t("monitoring.load.at_once", { n: view.at_once }) };
    const limit = of === "ram_pct" ? view.ram_limit : view.cpu_limit;
    return { of, top, floor, whole: 100, limit, name: t(of === "ram_pct" ? "monitoring.load.ram" : "monitoring.load.cpu"), limitWords: t("monitoring.load.limit", { share: pct(limit) }) };
  });
}

function Drawn({ view, points, now, mirror }: { view: LoadView; points: readonly LoadPoint[]; now: number; mirror: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(box);
  const id = useId().replace(/[^\w-]/g, "");
  const [at, setAt] = useState<number | null>(null);
  const from = now - DAY;
  const lanes = useMemo(() => lanesOf(view, points, h), [view, points, h]);
  const place = (x: number) => ((x - from) / DAY) * w;
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const part = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setAt(from + (mirror ? 1 - part : part) * DAY);
  };
  const label = [
    `${t("monitoring.load.ram")}: ${dayWords(points, "ram_pct", view.ram_limit)}`,
    `${t("monitoring.load.cpu")}: ${dayWords(points, "cpu_pct", view.cpu_limit)}`,
    t("monitoring.load.most", { n: sumOf(points, "runs").most ?? 0 }),
  ].join(". ");
  return (
    <div ref={box} className="lm-monitoring__plot" role="img" aria-label={label} onPointerMove={move} onPointerLeave={() => setAt(null)}>
      {w && h ? (
        <>
          <Lines lanes={lanes} points={points} from={from} to={now} w={w} h={h} mirror={mirror} id={id} />
          {at === null ? null : (
            <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
              <line className="lm-monitoring__hair" x1={mirror ? w - place(at) : place(at)} x2={mirror ? w - place(at) : place(at)} y1={NAME} y2={h} />
            </svg>
          )}
          {lanes.map((l) => (
            <span key={l.of} className="lm-monitoring__loadname" style={{ insetInlineStart: 0, insetBlockStart: l.top - NAME + 2 }}>
              <b>{l.name}</b>
              <small>{l.limitWords}</small>
              {l.of === "runs" && waitedOf(points) ? <small data-waited="">{t("monitoring.load.waited.mark")}</small> : null}
            </span>
          ))}
          <span className="lm-monitoring__ticks" aria-hidden="true">
            {ticksOf(from, now, w).map((k) =>
              place(k.at) > 30 && place(k.at) < w - 62 ? (
                <time key={k.at} style={{ insetInlineStart: place(k.at) }}>
                  {k.words}
                </time>
              ) : null,
            )}
            <time data-now="" style={{ insetInlineStart: w - 24 }}>
              {t("monitoring.chart.now")}
            </time>
          </span>
          {at === null ? null : <Tip at={at} point={pointAt(points, at)} x={place(at)} w={w} />}
        </>
      ) : null}
    </div>
  );
}

function Tip({ at, point, x, w }: { at: number; point: LoadPoint | undefined; x: number; w: number }) {
  return (
    <span className="lm-monitoring__tip" data-end={x > w / 2 ? "" : undefined} style={{ insetInlineStart: x, insetBlockStart: NAME }}>
      <b>{dateFormat({ weekday: "short", hour: "numeric", minute: "2-digit" }).format(at)}</b>
      {point ? (
        <>
          {point.ram_pct === undefined ? null : <span>{t("monitoring.load.ram.now", { share: pct(point.ram_pct) })}</span>}
          {point.cpu_pct === undefined ? null : <span>{t("monitoring.load.cpu.now", { share: pct(point.cpu_pct) })}</span>}
          <span>{[t("monitoring.load.projects", { n: point.runs }), t("monitoring.load.agents", { n: point.agents })].join(comma())}</span>
          {point.waited ? <span>{t("monitoring.load.waited.mark")}</span> : null}
        </>
      ) : (
        <span>{t("monitoring.load.gap")}</span>
      )}
    </span>
  );
}

/** Worked out again only for other minutes or another size: never while the pointer moves. */
const Lines = memo(function Lines({ lanes, points, from, to, w, h, mirror, id }: { lanes: Lane[]; points: readonly LoadPoint[]; from: number; to: number; w: number; h: number; mirror: boolean; id: string }) {
  const x = (at: number) => {
    const px = ((at - from) / (to - from)) * w;
    return (mirror ? w - px : px).toFixed(1);
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <Patterns id={id} />
      {lanes.map((l) => {
        const y = (v: number) => (l.floor - (Math.min(v, l.whole) / l.whole) * (l.floor - l.top)).toFixed(1);
        return (
          <g key={l.of}>
            {stretches(points, l.of, from, to).map((s) => {
              // a minute lasts until the next one; projects are whole and stand as steps
              const end = Math.min(to, s[s.length - 1]![0] + MINUTE);
              const crest = s.map(([at, v], i) => (i === 0 ? `M${x(at)} ${y(v)}` : l.of === "runs" ? `H${x(at)}V${y(v)}` : `L${x(at)} ${y(v)}`)).join("") + `H${x(end)}`;
              return (
                <g key={s[0]![0]} className="lm-monitoring__hill" data-now="">
                  <path d={`${crest}V${l.floor.toFixed(1)}H${x(s[0]![0])}Z`} fill={`url(#${id}-was)`} />
                  <path className="lm-monitoring__crest" d={crest} />
                </g>
              );
            })}
            <line className="lm-monitoring__loadlimit" x1="0" x2={w} y1={y(l.limit)} y2={y(l.limit)} />
            {l.floor < h - 1 ? <line className="lm-monitoring__ground" x1="0" x2={w} y1={l.floor} y2={l.floor} /> : null}
            {l.of === "runs" ? <path className="lm-monitoring__loadwaited" d={points.flatMap((p) => (p.waited ? `M${x(Date.parse(p.at))} ${l.top - 5}v6` : [])).join("")} /> : null}
          </g>
        );
      })}
    </svg>
  );
});

function List({ points, now }: { points: readonly LoadPoint[]; now: number }) {
  const hour = dateFormat({ weekday: "short", hour: "numeric" });
  const cell = (of: readonly LoadPoint[], figure: "ram_pct" | "cpu_pct") => {
    const { mean, most } = sumOf(of, figure);
    return mean === null || most === null ? t("monitoring.chart.unread") : t("monitoring.load.sum", { mean: pct(mean), most: pct(most) });
  };
  return (
    <div className="lm-monitoring__list" tabIndex={0} role="region" aria-label={t("monitoring.load.list")}>
      <table aria-label={t("monitoring.load.list")}>
        <thead>
          <tr>
            <th scope="col">{t("monitoring.load.hour")}</th>
            <th scope="col">{t("monitoring.load.ram")}</th>
            <th scope="col">{t("monitoring.load.cpu")}</th>
            <th scope="col">{t("monitoring.load.projects.most")}</th>
            <th scope="col">{t("monitoring.load.waited.head")}</th>
          </tr>
        </thead>
        <tbody>
          {hoursOf(points, now).map(({ from, points: of }) => (
            <tr key={from}>
              <th scope="row">{hour.format(from)}</th>
              {of.length ? (
                <>
                  <td>{cell(of, "ram_pct")}</td>
                  <td>{cell(of, "cpu_pct")}</td>
                  <td>{numberFormat().format(sumOf(of, "runs").most ?? 0)}</td>
                  <td>{waitedOf(of) ? lengthOf(waitedOf(of)) : "–"}</td>
                </>
              ) : (
                <td colSpan={4}>{t("monitoring.load.gap")}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
