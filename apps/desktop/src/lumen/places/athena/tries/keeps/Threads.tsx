// Every project a thread through time (ADR 0228): each thing she keeps is a mark on it, where it was learned; what is new has
// more room than what is old. So it is seen where she learned lately and where nothing was learned for a year. It is a
// table: found, sorted and paged in its head. A mark says its words; pressed, it opens beside.

import { type CSSProperties, type KeyboardEvent, useMemo, useRef, useState } from "react";
import type { MemoryRow, SpaceSummary } from "../../../../../lib/contract";
import { finder } from "../../../../../lib/find";
import { byUse, useMain } from "../../../../../main/store";
import { byName, numberFormat } from "../../../../locale/format";
import { t } from "../../../../locale/t";
import { useShownRoute } from "../../../../motion/passage";
import { useTyped } from "../../facts";
import { goTo, useHour, useSize, Waiting } from "../../kit";
import { originOf } from "../../words";
import { Find, OfProject, Opened, Pager, refOf, SaidWith, Things, usePlaceOf } from "./acts";
import { bySpace, lanesOf, paged, placeIn, ticksOf } from "./model";
import { useBox, useEverything, useHolding } from "./read";

/** A thread is at least so high, and at most; from there on it says its newest in words. px */
const LOW = 30;
const HIGH = 96;
const SAYS = 58;
const MARK = 11;
const LANE = 9;
/** The words over the threads take about so much of the width. px */
const TICK = 84;
/** The head of the table. px */
const HEAD = 48;
/** The newest that stand beside the threads while nothing is chosen. */
const NEWEST = 40;

type By = "used" | "name" | "n";

export function Threads() {
  const route = useShownRoute();
  const at = route.view === "athena" ? route.id : undefined;
  const all = useEverything("projects");
  const spaces = useMain((s) => s.spaces);
  const placeOf = usePlaceOf();
  const [typed, words, setTyped] = useTyped();
  const everything = useMemo(() => all.data?.rows ?? [], [all.data]);
  const holding = useHolding(everything, words);
  const [order, setOrder] = useState<{ by: By; up: boolean }>({ by: "used", up: false });
  const [page, setPage] = useState(0);
  const [mark, setMark] = useState<string | null>(null);
  const now = useHour();
  const body = useRef<HTMLDivElement>(null);
  const box = useBox(body, { w: 900, h: 560 });

  const facts = useMemo(() => bySpace(holding), [holding]);
  const rows = useMemo(() => {
    const finds = finder(words);
    const n = (s: SpaceSummary) => facts.get(s.id)?.length ?? 0;
    const sorts = { used: byUse, name: byName, n: (a: SpaceSummary, b: SpaceSummary) => n(b) - n(a) }[order.by];
    const found = spaces.filter((s) => n(s) || !finds || finds(s)).sort(sorts);
    return order.up ? found.reverse() : found;
  }, [spaces, facts, words, order]);
  const { letters } = useSize();
  const [w, h] = [box.w, box.h - HEAD * letters];
  const shown = paged(rows, Math.max(4, Math.floor(h / (LOW * letters))), page);
  const high = Math.min(HIGH, Math.max(LOW * letters, Math.floor(h / Math.max(1, shown.rows.length))));
  const oldest = useMemo(() => Math.min(now - 30 * 86_400_000, ...everything.map((f) => Date.parse(f.created))), [everything, now]);
  const ticks = useMemo(() => ticksOf(oldest, now, (TICK * letters) / Math.max(300, w * 0.6)), [oldest, now, w, letters]);

  const project = spaces.find((s) => s.id === at);
  const fact = mark ? everything.find((f) => f.id === mark) : undefined;
  const sort = (by: By, name: string) => (
    <th scope="col" aria-sort={order.by !== by ? undefined : order.up ? "ascending" : "descending"}>
      <button type="button" onClick={() => (setPage(0), setOrder({ by, up: order.by === by && !order.up }))}>
        {name} <span aria-hidden="true">{order.by !== by ? "↕" : order.up ? "↑" : "↓"}</span>
      </button>
    </th>
  );
  const listed = project ? [...(facts.get(project.id) ?? [])].sort((a, b) => Number(!!b.always) - Number(!!a.always)) : holding.slice(0, NEWEST);

  return (
    <div className="lm-keeps lm-keeps-threads">
      <div className="lm-keeps-panel">
        <div ref={body} className="lm-keeps-rows">
          <table aria-label={t("athena.projects")} style={{ "--lm-keeps-high": `${high}px` } as CSSProperties}>
            <thead>
              <tr>
                <th scope="col">
                  <Find typed={typed} onType={(x) => (setPage(0), setTyped(x))} label={t("athena.projects.find")} />
                </th>
                <th scope="col" aria-label={t("keeps.since")}>
                  <span className="lm-keeps-ticks" aria-hidden="true">
                    {ticks.map((x) => (
                      <i key={`${x.n}${x.unit}`} style={{ insetInlineStart: `${x.at * 100}%` }}>
                        {numberFormat({ style: "unit", unit: x.unit, unitDisplay: "short" }).format(x.n)}
                      </i>
                    ))}
                    <i style={{ insetInlineStart: "100%" }}>{t("keeps.now")}</i>
                  </span>
                </th>
                {sort("n", t("keeps.count"))}
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((s) => (
                <Thread key={s.id} project={s} facts={facts.get(s.id) ?? []} oldest={oldest} now={now} wide={w} high={high} on={s.id === at} mark={mark} ticks={ticks} onMark={setMark} onOpen={() => (setMark(null), goTo({ in: "projects", ...(s.id === at ? {} : { id: s.id }) }))} />
              ))}
            </tbody>
          </table>
          {all.data && !rows.length ? (
            <p className="lm-ath-quiet" role="status">
              {t(words ? "athena.find.none" : "athena.projects.none")}
            </p>
          ) : null}
          <Waiting part={all} again={all.again} />
        </div>
        <footer>
          <span>{rows.length ? t("keeps.shown.projects", { from: shown.from, to: shown.to, n: rows.length }) : null}</span>
          <Pager of={shown} onPage={setPage} />
        </footer>
      </div>
      <aside className="lm-keeps-panel lm-keeps-side">
        <header>
          <h3>
            <bdi>{fact ? placeOf(fact) : (project?.name ?? t("keeps.newest"))}</bdi>
          </h3>
          {fact || project ? (
            <button type="button" className="lm-ath-do" onClick={() => (fact ? setMark(null) : goTo({ in: "projects" }))}>
              {t("keeps.close")}
            </button>
          ) : null}
        </header>
        <div className="lm-keeps-scroll">
          {fact ? (
            <Opened key={fact.id} fact={fact} place={placeOf(fact)} onDone={() => setMark(null)} />
          ) : project ? (
            <OfProject project={project}>
              <Find typed={typed} onType={setTyped} label={t("athena.find")} space={project.id} />
              <Things facts={listed} label={project.name} />
              <SaidWith space={project.id} words={words} />
            </OfProject>
          ) : (
            <Things facts={listed} label={t("keeps.newest")} placeOf={placeOf} />
          )}
        </div>
      </aside>
    </div>
  );
}

interface ThreadProps {
  project: SpaceSummary;
  facts: readonly MemoryRow[];
  oldest: number;
  now: number;
  /** How wide all of the row is, and how high; px. */
  wide: number;
  high: number;
  on: boolean;
  mark: string | null;
  ticks: readonly { at: number }[];
  onMark: (id: string) => void;
  onOpen: () => void;
}
function Thread({ project, facts, oldest, now, wide, high, on, mark, ticks, onMark, onOpen }: ThreadProps) {
  const says = high >= SAYS;
  const places = useMemo(() => facts.map((f) => placeIn(Date.parse(f.created), oldest, now)), [facts, oldest, now]);
  const line = says ? high - 26 : high;
  const lanes = useMemo(() => lanesOf(places, (MARK + 1) / Math.max(300, wide * 0.6), Math.max(1, 1 + Math.floor((line - MARK) / LANE))), [places, wide, line]);
  const [near, setNear] = useState<string | null>(null);
  // one stop for the keyboard on each thread, and the arrows from mark to mark
  const step = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" || e.key === "ArrowRight" ? e.key : null;
    const now = e.target as HTMLElement;
    if (!by || !now.dataset.fact) return;
    const older = (by === "ArrowLeft") === (getComputedStyle(now).direction !== "rtl");
    const to = (older ? now.nextElementSibling : now.previousElementSibling) as HTMLElement | null;
    if (!to?.dataset.fact) return;
    e.preventDefault();
    e.stopPropagation();
    to.focus();
  };
  const told = facts.find((f) => f.id === near);
  return (
    <tr data-on={on || undefined}>
      <th scope="row">
        <button type="button" aria-pressed={on} data-project={project.id} data-ref={project.name} onClick={onOpen}>
          <bdi>{project.name}</bdi>
        </button>
      </th>
      <td>
        <div className="lm-keeps-thread" onKeyDown={step} onPointerLeave={() => setNear(null)}>
          {ticks.map((x) => (
            <u key={x.at} style={{ insetInlineStart: `${x.at * 100}%` }} />
          ))}
          <div style={{ blockSize: line }}>
            {facts.map((f, i) => (
              <button
                key={f.id}
                type="button"
                data-fact={f.id}
                data-by={f.by}
                data-always={f.always || undefined}
                data-was={f.was ? "" : undefined}
                data-ref={refOf(f, project.name)}
                aria-pressed={mark === f.id}
                aria-label={f.line}
                tabIndex={i ? -1 : 0}
                style={{ insetInlineStart: `${places[i]! * 100}%`, "--lm-keeps-lane": lanes[i] } as CSSProperties}
                onPointerEnter={() => setNear(f.id)}
                onFocus={() => setNear(f.id)}
                onBlur={() => setNear(null)}
                onClick={() => onMark(f.id)}
              />
            ))}
          </div>
          {says && facts[0] ? <p dir="auto">{facts[0].line}</p> : null}
          {told ? (
            <div className="lm-keeps-tip" data-end={placeIn(Date.parse(told.created), oldest, now) > 0.5 || undefined} style={{ insetInlineStart: `${placeIn(Date.parse(told.created), oldest, now) * 100}%` }}>
              <span dir="auto">{told.line}</span>
              <small>{originOf(told)}</small>
            </div>
          ) : null}
        </div>
      </td>
      <td>{facts.length || null}</td>
    </tr>
  );
}
