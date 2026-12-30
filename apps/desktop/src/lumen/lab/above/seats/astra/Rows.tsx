import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AboveState } from "../../design";
import { Branch } from "./Branch";
import { contains, within, type Atlas, type Kind, type Point } from "./atlas";
import { Icon } from "./Icon";
import { kind, number, state, w } from "./words";

export interface Actions {
  at: string;
  spoken: readonly string[];
  picked: Set<string>;
  excluded: Set<string>;
  select: boolean;
  open: (point: Point, select?: boolean) => void;
  sweep: (places: Point[]) => void;
  toggle: (p: Point) => void;
  inspect: (p: Point) => void;
}

export function Flag({ p, a }: { p: Point; a: Actions }) {
  return <>
    {a.picked.has(p.id) ? <Icon name="select" /> : a.select && <Icon name="circle" />}
    {a.at === p.id && <span title={w.here} aria-label={w.here}><Icon name="here" /></span>}
    {a.spoken.includes(p.id) && <span title={w.spoken} aria-label={w.spoken}><Icon name="speaking" /></span>}
  </>;
}

export function Inclusion({ p, a }: { p: Point; a: Actions }) {
  const out = a.excluded.has(p.id);
  return <button className="as-inclusion" title={out ? w.include : w.omit} aria-label={w.include + " " + p.name} aria-pressed={!out} onClick={() => a.toggle(p)}>
    <Icon name={out ? "box" : "checked"} size={19} />
  </button>;
}

function Label({ p, a, light }: { p: Point; a: Actions; light: (point?: Point) => void }) {
  return <button className="as-label" onMouseEnter={() => light(p)} onMouseLeave={() => light()} onFocus={() => light(p)} onBlur={() => light()} title={p.name + " · " + state[p.state]} data-mark={a.picked.has(p.id) || a.spoken.includes(p.id) || p.id === a.at || undefined}
    onClick={e => a.open(p, e.shiftKey)}>
    <Flag p={p} a={a} />
    <bdi>{w.name(p)}</bdi>
    {p.end > p.first+1 && <small>{number(p.end - p.first - 1)}</small>}
  </button>;
}

interface Props {
  atlas: Atlas;
  a: Actions;
  root: Point;
  impact: boolean;
  filter?: Kind;
  status?: AboveState;
  cursors: Map<string, string>;
  choose: (key: string, id: string) => void;
}

function Row({ atlas, a, root, impact, filter, status, cursors, choose, largest, p, marks, points, hits, width }: Props & {
  p: Point; largest: number; marks: Map<number, string>; points: Point[]; hits: Point[]; width: number;
}) {
  const cursor = JSON.stringify([p.id, status, filter]);
  const setCurrent = (id: string) => choose(cursor, id);
  const shown = status ? points.filter(q => q.state === status) : filter ? hits.filter(q => q.change!.how === filter) : hits;
  const active = shown.find(q => q.id === cursors.get(cursor)) ?? shown[0];
  const change = active?.change;
  const muted = (impact || !!status) && !active;
  const hue = atlas.hues[p.area];
  const openCount = points.filter(q => q.state === "open").length;
  const emptyCount = points.filter(q => q.state === "empty").length;
  const picked = points.filter(q => a.picked.has(q.id) || a.spoken.includes(q.id) || q.id === a.at);
  const [lit, light] = useState<Point>();
  const candidates: Point[] = [];
  const added = hits.filter(q => q.change?.how === "new").length;
  // Budget by the name's length. Prefer the current place and the names Athena is saying.
  let room = width;
  const visible = picked.filter(q => q !== p);
  for (const q of new Set([...visible.filter(q => q.id === a.at || a.spoken.includes(q.id)), ...visible, ...p.children])) {
    const cost = Math.min(42, q.name.length) * 7.9 + (q.children.length ? 28 : 0) +
      (a.select || picked.includes(q) ? 30 : 0) + Math.max(23, window.innerWidth * .017);
    if (candidates.length && cost + (q === p.children.at(-1) ? 0 : 58) > room) break;
    candidates.push(q);
    room -= cost;
  }
  const rest = p.children.filter(c => !candidates.includes(c)).length;
  const index = active ? shown.indexOf(active) : -1;
  const step = (delta: number) => setCurrent(shown[(index+delta+shown.length)%shown.length]!.id);
  const qualify = active && active.parent && active.parent !== p &&
    (shown.some(q => q !== active && q.name === active.name) || (change?.how !== "clash" && active.name.length + (change?.why.length ?? 100) < 52));
  return <div className="as-row" data-area-hue="" style={{ "--lm-hue": hue ?? 248 } as CSSProperties}
    data-leaf={points.length === 1 || undefined} data-muted={muted || undefined} data-tone={change?.how ?? (active && status)} data-live={picked.length > 0 || undefined}>
    <button className="as-area" onClick={e => a.open(p, e.shiftKey)}
      title={[...new Set([p.name, w.places(points.length), w.openCount(openCount), w.emptyCount(emptyCount)])].join(" · ")}>
      <span><Flag p={p} a={a} /><bdi>{w.name(p)}</bdi></span>
      <small>
        {!impact && points.length === 1 ? <span data-state={p.state}>{state[p.state]}</span> : status ? <bdi dir="ltr">{w.total(shown.length,points.length)}</bdi> : impact && hits.length ? <bdi dir="ltr">{w.reach(hits.length - added, points.length, added)}</bdi>
          : <><bdi dir="ltr">{openCount && emptyCount ? number(points.length) : w.places(points.length)}</bdi>
             {openCount > 0 && <em dir="ltr">{w.openCount(openCount)}</em>}
             {emptyCount > 0 && <span dir="ltr">{w.emptyCount(emptyCount)}</span>}</>}
      </small>
    </button>
    <Branch points={points} largest={largest} marks={marks} active={lit ?? active} hits={shown}
      onOpen={(q, select) => {
        if (q !== active && shown.includes(q) && !select && !a.select) setCurrent(q.id);
        else a.open(q, select);
      }} onSweep={a.sweep} />
    {active ? <>
      <div aria-live="polite" className="as-annotation" data-out={a.excluded.has(active.id) || undefined}>
        <button className="as-reason" title={active.name + " · " + (change?.why ?? active.text)} onClick={e => a.open(active, e.shiftKey)}>
          {change && <Icon name={change.how} size={16} />}
          <span><Flag p={active} a={a} />
            <strong data-text={!!(change?.why || active.text)}>{qualify && <small><bdi>{active.parent?.name}</bdi> › </small>}<bdi>{w.name(active)}</bdi></strong>
            <span className="as-sr">{change ? kind[change.how] : state[active.state]}</span>
            <bdi>{change?.why ?? active.text}</bdi>
          </span>
        </button>
        {change && <Inclusion p={active} a={a} />}
      </div>
      <div className="as-counts">
        {shown.length > 1 && <>
          <button title={w.previous} aria-label={w.previous + " · " + p.name} onClick={() => step(-1)}><Icon name="prev" /></button>
          {change ? <button className="as-pages" title={w.areaReview(p.name)} aria-label={w.areaReview(p.name)} onClick={() => a.inspect(p)}>
            <bdi dir="ltr">{w.page(index+1,shown.length)}</bdi>
          </button> : <span dir="ltr">{w.page(index+1,shown.length)}</span>}
          <button title={w.next} aria-label={w.next + " · " + p.name} onClick={() => step(1)}><Icon name="next" /></button>
        </>}
      </div>
    </> : <div className="as-names">
      {candidates.map(q => <Label key={q.id} p={q} a={a} light={light} />)}
      {rest > 0 && <button className="as-more" dir="ltr" onClick={() => a.open(p)}>{w.plus(rest)}</button>}
      {!p.children.length && <button className="as-blurb" onClick={() => a.open(p)}><bdi>{p.text || (root === atlas.root ? state[p.state] : w.noText)}</bdi></button>}
    </div>}
  </div>;
}

export function Rows(props: Props) {
  const { root, atlas, a, impact, filter } = props;
  const rows = useMemo(() => root.children.map(p => ({
    p, points: within(atlas,p), hits: impact ? atlas.touched.filter(q => contains(p,q)) : [],
  })), [atlas, root, impact]);
  const largest = Math.max(1,...rows.map(r => r.points.length));
  const marks = new Map<number, string>();
  if (impact) for (const p of atlas.touched.slice().reverse()) {
    if (!a.excluded.has(p.id) && (!filter || filter === p.change!.how)) marks.set(p.first, p.change!.how);
  }
  if (props.status) for (const p of atlas.order) if (p.state === props.status) marks.set(p.first, props.status);
  for (const id of [...a.picked, ...a.spoken, a.at]) {
    const p = atlas.byId.get(id);
    if (p) marks.set(p.first, "here");
  }
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [subtitles, setSubtitles] = useState(false);
  const [width, setWidth] = useState(window.innerWidth * .524);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => {
      const height = el.clientHeight - 10;
      const fontSize = parseFloat(getComputedStyle(el).fontSize);
      const capacity = Math.max(1, Math.floor(height / Math.max(43, fontSize * 2.85)));
      const folded = !impact && !props.status && rows.length > capacity;
      const count = folded ? Math.min(Math.ceil(rows.length/capacity),Math.max(1,Math.floor(el.clientWidth/380))) : 1;
      setColumns(count);
      setSubtitles(count > 1 && height / Math.ceil(rows.length/count) >= fontSize*4.2);
      const row = el.querySelector(".as-row");
      if (!row) return;
      const style = getComputedStyle(row);
      const [area, tree] = style.gridTemplateColumns.split(" ").map(parseFloat);
      const available = count > 1 ? row.clientWidth : row.clientWidth - area! - tree! - 2*parseFloat(style.columnGap);
      setWidth(available * 15/fontSize);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [impact, props.status, rows.length, columns]);
  const min = impact || props.status ? 46 : 42;
  return <div ref={ref} className="as-scroll as-rows" data-fold={columns > 1 ? columns : undefined} data-subtitles={subtitles || undefined} style={{
    gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`, gridAutoRows: `minmax(${min}px, 1fr)` }}>
    {rows.map(row => <Row key={row.p.id + "/" + filter} {...props} {...row} largest={largest} width={width} marks={marks} />)}
  </div>;
}
