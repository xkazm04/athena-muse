import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AboveProps } from "../../design";
import { fullName } from "../../Ring";
import type { Point, Ring } from "../../round";
import { leader, spread, sample, type Item, type Kind, type Review } from "./review";
import { count, kind, w } from "./words";

export interface Room {
  ring: Ring;
  cx: number;
  cy: number;
  r: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  spot: (id: string) => Point;
}
export interface Session {
  review: Review;
  arrival: (id: string) => number;
  preview: Kind | null;
  previewKind: (how: Kind | null) => void;
  current: Item | null;
  peek: Item | null;
  deciding: boolean;
  omitted: ReadonlySet<string>;
  pick: (id: string | null) => void;
  decide: () => void;
  next: () => void;
  previous: () => void;
  toggle: (id: string) => void;
  reset: () => void;
}
type Props = { room: Room; session: Session; actions: AboveProps };

const symbol = { clash: "×", changes: "●", again: "○", helps: "+", new: "✦" };
const firstSentence = (s: string) => s.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? s;

function Arrow({ back = false }: { back?: boolean }) {
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ transform: back ? "rotate(180deg)" : undefined }}>
    <path d="M2 9h13m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function Lead({ from, x, y, tone, strong, avoid }: { from: Point; avoid?: Point; x: number; y: number; tone?: Kind; strong?: boolean }) {
  const end = x + (x < from.x ? 1 : -1) * 10;
  return <svg className="thread" data-kind={tone} data-strong={strong || undefined} aria-hidden="true">
    <path d={leader(from, { x: end, y }, avoid)} />
    <circle cx={end} cy={y} r={2.25} />
  </svg>;
}

export function Proposal(props: Props) {
  const { room, session, actions } = props;
  const { ring, top, bottom, left, right, cx, cy, r, spot } = room;
  const { review, current, omitted, pick, next, previous, decide, deciding } = session;
  const displayed = current ?? session.peek;
  const { source, groups, impact } = review;
  const names = useMemo(() => new Map(review.items.map(({ id }) => [id, fullName(ring, id)])), [review, ring]);
  const group = groups.find(g => g.how === displayed?.how) ?? groups[0];
  const last = current && group?.list.at(-1) === current;
  const index = group && displayed ? group.list.indexOf(displayed) : -1;
  const [height, setHeight] = useState(180);
  const intro = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = intro.current;
    if (!el) return;
    const read = () => setHeight(el.offsetHeight);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [deciding]);
  const gap = Math.min(92, Math.max(34, right - cx - r - 410));
  const start = cx + r + gap;
  const end = cx - r - gap;
  const width = Math.min(406, right - start - 26, end - left - 26);
  const startY = top + Math.max(8, (bottom - top - height * 2) * 0.32);
  const floor = startY + height + 12;
  const origin = source && ring.places.get(source.id);
  const parent = origin?.up && ring.places.get(origin.up);
  const area = (id: string) => ring.places.get(ring.areaOf.get(id) ?? "")?.name;
  const tint = (id: string) => ({ "--lm-hue": actions.design.hues[ring.areaOf.get(id) ?? ""] ?? 200 }) as CSSProperties;
  const choose = (how: Kind) => {
    const items = groups.find(g => g.how === how)!.list;
    pick(items[how === current?.how ? (index + 1) % items.length : 0]!.id);
  };
  const reason = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState(168);
  useLayoutEffect(() => {
    const el = reason.current;
    if (!el) return;
    const read = () => setLines(el.offsetHeight + 12);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [displayed, current, deciding]);

  if (deciding) return <Decision {...props} start={start} end={end} />;

  const markSource = source && spot(source.id);
  const cluster = groups.find(g => g.how === session.preview) ?? groups[0];
  const relevant = cluster?.list.filter(i => i.id !== source?.id) ?? [];
  const titles = sample(relevant, 5);
  const labels = titles.map(item => {
    const p = spot(item.id);
    return { item, p, left: p.x < cx + r * 0.1, y: cy + (p.y - cy) * 1.32 };
  });
  const marks = [true, false].flatMap(side => spread(labels.filter(l => l.left === side), (side ? top : floor) + 31, bottom - 31, 64));
  const focus = displayed && spot(displayed.id);
  const side = focus && (focus.x < cx + r * 0.1 || bottom - floor < lines);
  const x = side ? end : start;
  const y = focus ? Math.max(side ? top + 10 : floor, Math.min(bottom - lines, focus.y - 42)) : 0;
  return <>
    {source && !displayed && <Lead from={spot(source.id)} x={start} y={startY + 45} strong />}
    <div className="proposal" ref={intro} style={{ left: start, top: startY, width }}>
      {source && <button className="origin" type="button" onClick={() => pick(source.id)} data-area-hue="" style={tint(source.id)}>
        <span aria-hidden="true">✦</span> {area(source.id)}{parent && parent.name !== area(source.id) && parent.up ? " / " + parent.name : ""}
      </button>}
      <button type="button" className="idea" onClick={decide} title={w.more}>{firstSentence(impact.said)}</button>
      <div className="kinds" data-many={groups.length > 4 || undefined}>
        {groups.map(({ how, list }) => <button key={how} type="button" data-kind={how} aria-pressed={current?.how === how} onPointerEnter={() => session.previewKind(how)} onPointerLeave={() => session.previewKind(null)} onClick={() => choose(how)}>
          <span aria-hidden="true">{symbol[how]}</span>{count(how, list.length)}
        </button>)}
      </div>
      <div className="actions">
        {group && <button type="button" className="primary step" onClick={next}>
          {current ? last ? w.decide : w.next : w.review(groups[0]!.how)} <Arrow />
        </button>}
        {current && <button type="button" aria-label={w.prev} title={w.prev} onClick={previous}><Arrow back /></button>}
        {current && <button type="button" onClick={() => pick(null)}>{w.overview}</button>}
        {!last && <button type="button" onClick={decide}>{w.decide}</button>}
      </div>
    </div>
    {!displayed && marks.map(({ item, p, y, left }) => {
      const anchor = cx + (left ? -1 : 1) * (r + 36 - Math.abs(y - cy) * 0.17);
      return <div key={item.id} style={{ opacity: session.arrival(item.id) }}>
        <Lead from={p} x={anchor} y={y} tone={item.how} avoid={markSource} />
        <button type="button" data-kind={item.how} data-omitted={omitted.has(item.id) || undefined} className="callout" data-area-hue="" onClick={() => pick(item.id)}
          style={{ ...tint(item.id), left: anchor, top: y, transform: left ? "translate(-100%, -50%)" : "translateY(-50%)", textAlign: left ? "right" : "left", maxWidth: (left ? anchor - room.left : right - anchor) - 18 }}>
          <small>{area(item.id)}</small><b>{names.get(item.id)}</b>
        </button>
      </div>;
    })}
    {displayed && focus && group && <>
      <Lead from={focus} x={x} y={y + 38} tone={displayed.how} avoid={markSource} strong />
      <section className="reason" data-peek={session.peek ? "" : undefined} data-scroll="" data-kind={displayed.how} style={{ left: side ? x - width : x, top: y, width, maxHeight: bottom - y }} aria-live="polite">
        <div ref={reason} key={displayed.id} className="arrival">
          <div className="context"><b>{kind[displayed.how]} {w.progress(index + 1, group.list.length)}</b> · {area(displayed.id)}</div>
          <h2>{names.get(displayed.id)}</h2>
          <p>{displayed.why}</p>
          {current && <div className="actions">
            <button type="button" onClick={() => session.toggle(displayed.id)}>{omitted.has(displayed.id) ? w.restore : w.omit}</button>
            <button type="button" onClick={() => actions.onAbout([displayed.id])}>{w.ask}</button>
            {!!omitted.size && <button type="button" onClick={decide}>{w.without(omitted.size)}</button>}
          </div>}
        </div>
      </section>
    </>}
  </>;
}

function Decision({ session, room, actions, start, end }: Props & { start: number; end: number }) {
  const { impact } = session.review;
  const { ring, cy, bottom, top, left, right } = room;
  const { omitted } = session;
  const width = Math.min(400, end - left - 24, right - start - 24);
  const style = { width, top: cy, maxHeight: bottom - top - 26 };
  return <>
    <section className="decision arrival" data-scroll="" style={{ ...style, left: end - width }}>
      <h2>{firstSentence(impact.said)}</h2>
      <p>{impact.said.slice(firstSentence(impact.said).length)}</p>
      <p>{impact.says}</p>
      <div className="actions"><button type="button" onClick={() => session.pick(null)}><Arrow back />{w.overview}</button></div>
    </section>
    <section className="decision arrival" data-scroll="" style={{ ...style, left: start }} aria-live="polite">
      {impact.ask && <><h2 className="question">{impact.ask}</h2>
        <div className="actions"><button type="button" className="answer" onClick={actions.onAnswer}>{w.answer}<Arrow /></button></div></>}
      <p>{w.touched(impact.hits.length)} · {count("new", impact.added.length)}</p>
      {omitted.size > 0 && <div className="exceptions">
        <b>{w.without(omitted.size)}</b>
        {[...omitted].map(id => <button key={id} type="button" onClick={() => session.pick(id)}>{fullName(ring, id)}</button>)}
        <button type="button" onClick={session.reset}>{w.reset}</button>
      </div>}
      <div className="actions">
        <button type="button" className="primary" onClick={() => actions.onTake([...omitted])}>{w.take(omitted.size)}</button>
        <button type="button" onClick={actions.onLeave}>{w.leave}</button>
        <button type="button" onClick={session.previous}>{w.back}</button>
      </div>
    </section>
  </>;
}
