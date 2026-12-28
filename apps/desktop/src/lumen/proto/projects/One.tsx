// Paths (ADR NEXT-sp): every project is a road, and all of them are one picture. A kind is a road of as many strands as it
// has projects: each is bright as far as its project has come, and dotted from there to the end, where what is over has
// arrived. What waits for the person stands there in amber with its name, and what moves as far as there is room; every
// other head says its name when it is pointed at, reached with the arrows or looked for. Pressing a kind brings its own
// roads over the whole window: there each has what is done, now and next, and all of them pass now at the same place.

import { type CSSProperties, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { t } from "../../locale/t";
import { inLetters, onLetters } from "../../theme/letters";
import { flyFrom, type Places, placesIn } from "./fly";
import { useHand } from "./hand";
import type { Mark } from "./marks";
import type { Group, Item } from "./model";
import { type Board, heardOf, Name, Portfolio, useCarries } from "./parts";
import { stepsAt, type Strand, strandOf, type Way, type Ways, waysOf } from "./paths";
import { byAge, edgeOf, lightOf, lineWide, nameWide } from "./sky";
import { groupWord, lifeWord, newWord, standWord, waitWord, yearsOf } from "./words";

/** From so far the hand still means a head. */
const REACH_PX = 34;
/** Words end so far before the edge of the window. */
const EDGE_PX = 40;
/** The field before it is laid out. */
const FIELD = { w: 1000, h: 560 };

export default function One() {
  const [near, setNear] = useState<string | null>(null);
  return (
    <Portfolio version="one" back={() => setNear(null)}>
      {(board) => <Paths board={board} near={near} onNear={setNear} />}
    </Portfolio>
  );
}

function Paths({ board, near, onNear }: { board: Board; near: string | null; onNear: (name: string | null) => void }) {
  const root = useRef<HTMLDivElement>(null);
  // the kinds stand in the order they came, so each has its height from day to day
  const groups = useMemo(() => byAge(board.groups).map((name) => board.groups.find((g) => g.name === name)!), [board.groups]);
  const open = groups.find((g) => g.name === near);
  const was = useRef<Places>(new Map());
  const go = (name: string | null) => {
    was.current = placesIn(root.current);
    onNear(name);
  };
  // the names go from the whole picture to their rows, and back
  useLayoutEffect(() => {
    flyFrom(root.current, was.current);
    was.current = new Map();
  }, [open]);
  return (
    <div ref={root} className="lm-pp-projects-one" data-near={open ? "" : undefined}>
      {open ? <Near group={open} next={groups[(groups.indexOf(open) + 1) % groups.length]!} board={board} onNear={go} /> : <Whole groups={groups} board={board} onNear={go} />}
    </div>
  );
}

// ---------- all of them ----------

function Whole({ groups, board, onNear }: { groups: readonly Group[]; board: Board; onNear: (name: string) => void }) {
  const { mirror, lit, now } = board;
  const [letters, grew] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLetters(grew), []);
  const [{ w, h }, setSize] = useState(FIELD);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `letters`: the heights hold them
  const all = useMemo(() => waysOf(groups, w, h, edgeOf(w), lit), [groups, w, h, lit, letters]);
  const x = (at: number) => (mirror ? w - at : at);
  const marks = useMemo<Mark[]>(() => all.ways.flatMap((way) => [...way.strands.map((s) => ({ id: s.item.id, x: mirror ? w - s.x : s.x, y: s.y })), ...way.ended.map((e) => ({ id: e.item.id, x: mirror ? w - e.x : e.x, y: e.y }))]), [all, mirror, w]);
  const kindAt = (_: number, y: number) => all.ways.find((way) => y >= way.from - 2 && y <= way.to + 2)?.group.name ?? null;
  const { at, over, field } = useHand(board, marks, REACH_PX, kindAt, onNear);
  const { ref } = field;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => el.clientWidth && setSize((is) => (is.w === el.clientWidth && is.h === el.clientHeight ? is : { w: el.clientWidth, h: el.clientHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  const shade = useId();
  const kind = at !== null ? all.ways.find((way) => way.group.items.some((i) => i.id === at))?.group.name : over;
  // one kind is meant: the others step back; and so do, while something is looked for, the kinds it is not in
  const back = ({ group }: Way) => (kind ?? null) !== null ? kind !== group.name : !!lit && !group.items.some((i) => lit.has(i.id));
  return (
    <>
      <div className="lm-pp-projects-one__ends" aria-hidden="true">
        <span style={{ insetInlineStart: all.begin }}>{t("pp.projects.from")}</span>
        <span style={{ insetInlineStart: all.end }}>{t("pp.projects.to")}</span>
      </div>
      {/* all of it stands by the field's own left; the words in it are read their own way */}
      <div {...field} className="lm-pp-projects-one__field" dir="ltr" data-means={at !== null || over !== null ? "" : undefined}>
        <svg className="lm-pp-projects-one__strands" aria-hidden="true">
          <linearGradient id={shade} gradientUnits="userSpaceOnUse" x1={x(all.parts)} x2={x(all.end)} y1="0" y2="0">
            <stop offset="0" />
            <stop offset="1" />
          </linearGradient>
          {all.ways.map((way) => (
            <g key={way.group.name} data-back={back(way) ? "" : undefined}>
              {way.strands.map((s) => (
                <Road key={s.item.id} strand={s} way={way} all={all} x={x} shade={shade} at={at === s.item.id} dim={!!lit && !lit.has(s.item.id)} light={lightOf(s.item, now)} />
              ))}
              <path data-is="stem" d={`M${x(0)} ${way.mid}H${x(all.parts)}`} />
              {way.strands.length ? null : <path data-is="stem" d={`M${x(all.parts)} ${way.mid}H${x(all.meets)}`} />}
              <path data-is="end" d={`M${x(all.meets)} ${way.mid}H${x(all.meets + 8)}`} />
            </g>
          ))}
        </svg>
        {all.ways.map((way) => (
          <section key={way.group.name} className="lm-pp-projects-one__way" aria-label={groupWord(way.group.name)} data-back={back(way) ? "" : undefined}>
            <span className="lm-pp-projects-one__lane" data-group={way.group.name || undefined} style={{ insetBlockStart: way.from, blockSize: way.to - way.from }} />
            <button type="button" className="lm-pp-projects-one__kind" data-group={way.group.name} aria-label={t("pp.projects.near", { name: groupWord(way.group.name), n: way.group.items.length })} style={{ transform: `translate(${mirror ? w - all.parts + 14 : edgeOf(w)}px, ${way.mid}px) translate(0, -50%)`, inlineSize: all.parts - edgeOf(w) - 14 }} onClick={() => onNear(way.group.name)}>
              <span dir={mirror ? "rtl" : "ltr"}>
                <b dir="auto" data-flies={`kind ${way.group.name}`}>
                  {groupWord(way.group.name)}
                </b>
              </span>
            </button>
            {way.strands.map((s) => (
              <Head key={s.item.id} item={s.item} strand={s} x={x(s.x)} y={s.y} board={board} at={at === s.item.id} dim={!!lit && !lit.has(s.item.id)} />
            ))}
            {way.ended.map((e) => (
              <Head key={e.item.id} item={e.item} x={x(e.x)} y={e.y} board={board} at={at === e.item.id} dim={!!lit && !lit.has(e.item.id)} />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

function Road({ strand, way, all, x, shade, at, dim, light }: { strand: Strand; way: Way; all: Ways; x: (at: number) => number; shade: string; at: boolean; dim: boolean; light: number }) {
  const { done, ahead } = strandOf(strand, way.mid, all, x);
  const { item } = strand;
  return (
    <g data-life={item.life} data-at={at ? "" : undefined} data-dim={dim ? "" : undefined} style={{ "--lm-pp-light": light } as CSSProperties}>
      <path data-is="done" d={done} stroke={at || item.life === "waits" ? undefined : `url(#${shade})`} />
      <path data-is="ahead" d={ahead} />
      {at
        ? stepsAt(item, all).map((s, i) => {
            const { state } = item.steps[i]!;
            return state === "now" ? null : <circle key={i} data-state={state} cx={x(Math.min(s, state === "done" ? strand.x - 6 : Infinity))} cy={strand.y} r="3" />;
          })
        : null}
    </g>
  );
}

/** Where a project stands, and what is said of it there. */
function Head({ item, strand, x, y, board, at, dim }: { item: Item; strand?: Strand; x: number; y: number; board: Board; at: boolean; dim: boolean }) {
  const { mirror, now, w } = board;
  const how = [waitWord(item), newWord(item)].filter(Boolean).join(" · ") || lifeWord(item, now);
  const step = item.steps[item.now]?.text;
  const says = strand?.says ?? 0;
  const more = `${how}${step ? ` · ${step}` : ""}`;
  // what is said only when it is asked for stands before the head where there is no room behind it
  const wide = Math.max(nameWide(item), lineWide(more)) + EDGE_PX;
  const before = says ? strand!.before : (mirror ? x : w - x) < wide;
  return (
    <button
      type="button"
      className="lm-pp-projects-one__head"
      data-project={item.id}
      data-life={item.life}
      data-none={item.steps.length ? undefined : ""}
      data-at={at ? "" : undefined}
      data-dim={dim ? "" : undefined}
      tabIndex={at || item.life === "waits" ? 0 : -1}
      aria-label={heardOf(item, how)}
      style={{ transform: `translate(${x}px, ${y}px)`, "--lm-pp-light": lightOf(item, now) } as CSSProperties}
    >
      <i />
      {says || at ? (
        <span className="lm-pp-projects-one__words" data-side={before !== mirror ? "left" : "right"} data-asked={says ? undefined : ""}>
          <span dir={mirror ? "rtl" : "ltr"}>
            <Name item={item} flies />
            {at ? (
              <small dir="auto">{more}</small>
            ) : says === 2 ? (
              <small>
                <bdi>{step ?? (item.steps.length ? how : t("pp.projects.road.none"))}</bdi>
              </small>
            ) : null}
          </span>
        </span>
      ) : null}
    </button>
  );
}

// ---------- one kind ----------

/** So many steps ahead have their words on the page, and one where many come: the talk has all of them. */
const AHEAD = 2;
/** So high is a row that says all of it, and one that says it in one line. */
const ALL_PX = 57;
const LINE_PX = 29;
/** Over the rows: the way back, and where now is. */
const OVER_PX = 34;
/** A kind with few projects has so much of the free room over each of its rows, and never more than so many px. */
const FREE = 0.62;
const FREE_PX = 72;
/** Less than so much is what every row has. */
const ROW_PX = 8;

/** Which rows say it in one line: none where the window holds all of them, else what is quiet first, and what waits last. */
function thinIn(items: readonly Item[], room: number): ReadonlySet<string> {
  const quiet = (i: Item) => i.life === "asleep" || i.life === "over";
  for (const thin of [() => false, quiet, (i: Item) => i.life !== "waits", () => true]) {
    const all = new Set(items.filter(thin).map((i) => i.id));
    if (inLetters((items.length - all.size) * ALL_PX + all.size * LINE_PX) <= room || all.size === items.length) return all;
  }
  return new Set();
}

function Near({ group, next, board, onNear }: { group: Group; next: Group; board: Board; onNear: (name: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [letters, grew] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLetters(grew), []);
  const [room, setRoom] = useState(FIELD.h);
  useLayoutEffect(() => {
    if (ref.current?.clientHeight) setRoom(ref.current.clientHeight - inLetters(OVER_PX));
  }, [board.w, board.h, letters]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `letters`: the heights hold them
  const thin = useMemo(() => thinIn(group.items, room), [group, room, letters]);
  // many rows of large letters stand closer, before the window has to be moved for them
  const tight = thin.size === group.items.length && inLetters(thin.size * LINE_PX) > room;
  // and few rows stand further apart, with larger names, so that the window is theirs
  const free = thin.size ? 0 : Math.max(0, Math.min(FREE_PX, ((room - inLetters(group.items.length * ALL_PX)) / group.items.length) * FREE));
  const wires = useWires(ref, `${free} ${group.items.map((i) => i.id).join()} ${board.w} ${room} ${letters} ${tight}`);
  // from row to row with the arrows
  board.arrows.current = (way) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>("[data-project]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const by = way === "ArrowDown" ? 1 : way === "ArrowUp" ? -1 : 0;
    if (by || at < 0) (at < 0 ? all[0] : all[Math.max(0, Math.min(all.length - 1, at + by))])?.focus();
  };
  useEffect(() => {
    const { arrows } = board;
    return () => void (arrows.current = null);
  }, [board.arrows]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = groupWord(group.name);
  return (
    <div ref={ref} className="lm-pp-projects-one__near" data-tight={tight ? "" : undefined} data-few={free >= FREE_PX / 2 ? "" : undefined} style={free > ROW_PX ? ({ "--lm-pp-row": `${free.toFixed(0)}px` } as CSSProperties) : undefined}>
      <nav className="lm-pp-projects-one__over">
        <button type="button" title={t("pp.projects.paths.back")} onClick={() => onNear(null)}>
          <span aria-hidden="true">{board.mirror ? "›" : "‹"}</span> {t("pp.projects.paths")}
        </button>
        <span className="lm-pp-projects-one__path" aria-hidden="true">
          <span />
          <span />
          <b>{t("pp.projects.now")}</b>
        </span>
        {next !== group ? (
          <button type="button" onClick={() => onNear(next.name)}>
            <bdi>{groupWord(next.name)}</bdi> <span aria-hidden="true">{board.mirror ? "‹" : "›"}</span>
          </button>
        ) : null}
      </nav>
      <section className="lm-pp-projects-one__band" data-group={group.name || undefined} aria-label={name}>
        <h2 className="lm-pp-projects-one__title">
          <b dir="auto" data-flies={`kind ${group.name}`}>
            {name}
          </b>
          <small>{group.items.length}</small>
        </h2>
        <svg className="lm-pp-projects-one__wires" aria-hidden="true">
          {wires.map((d, i) => (
            <path key={i} d={d} data-waits={group.items[i + 1]?.waits ? "" : undefined} />
          ))}
        </svg>
        <ul className="lm-pp-projects-one__rows">
          {group.items.map((item, i) => (
            <li key={item.id} style={{ "--lm-i": Math.min(i, 12) } as CSSProperties}>
              <Path item={item} board={board} group={group.name} thin={thin.has(item.id)} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Path({ item, board, group, thin }: { item: Item; board: Board; group: string; thin: boolean }) {
  const carry = useCarries();
  const now = item.steps[item.now];
  const ahead = item.steps.filter((s) => s.state === "ahead");
  const told = ahead.length > AHEAD + 1 ? 1 : AHEAD;
  const how = [waitWord(item), newWord(item)].filter(Boolean).join(" · ");
  const last = lifeWord(item, board.now);
  return (
    <button
      type="button"
      className="lm-pp-projects-one__path"
      data-project={item.id}
      data-life={item.life}
      data-thin={thin ? "" : undefined}
      data-dim={board.lit && !board.lit.has(item.id) ? "" : undefined}
      aria-label={heardOf(item, how || last)}
      onClick={(e) => board.open(item.id, e.currentTarget)}
      {...carry(item, group)}
    >
      <span className="lm-pp-projects-one__words">
        <Name item={item} flies />
        <span className="lm-pp-projects-one__stand" dir={item.stand ? "auto" : undefined}>
          {item.life === "over" ? yearsOf(item) : standWord(item)}
        </span>
      </span>
      <span className="lm-pp-projects-one__done" data-none={item.done ? undefined : ""}>
        {item.steps.slice(0, item.done).map((s, i) => (
          <i key={i} data-state="done" title={s.text} />
        ))}
      </span>
      <span className="lm-pp-projects-one__road" data-none={item.steps.length ? undefined : ""} data-over={item.life === "over" ? "" : undefined}>
        <span className="lm-pp-projects-one__step" data-state="now">
          {thin ? null : <small>{how}</small>}
          <span dir="auto">{now?.text ?? (item.life === "over" ? last : item.steps.length ? "" : t("pp.projects.road.none"))}</span>
          <i data-state={item.life === "over" ? "over" : now ? "now" : "none"} />
        </span>
        {ahead.slice(0, told).map((s, i) => (
          <span key={i} className="lm-pp-projects-one__step" data-state="ahead">
            {thin ? null : <small>{i ? "" : t("pp.projects.then")}</small>}
            <span dir="auto">{s.text}</span>
            <i data-state="ahead" />
          </span>
        ))}
        {ahead.length > told ? (
          <span className="lm-pp-projects-one__more" title={t("pp.projects.road.more", { n: ahead.length - told })}>
            {ahead.slice(told).map((_, i) => (
              <i key={i} data-state="ahead" />
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** From the line the kind's name stands on, one line goes down to each of its other rows. */
function useWires(ref: React.RefObject<HTMLElement>, key: string): string[] {
  const [wires, setWires] = useState<string[]>([]);
  useLayoutEffect(() => {
    const band = ref.current;
    if (!band) return;
    const draw = () => {
      const svg = band.querySelector(".lm-pp-projects-one__wires")?.getBoundingClientRect();
      const rows = [...band.querySelectorAll<HTMLElement>("[data-project]")];
      if (!svg?.width || !rows.length) return setWires([]);
      const ends = rows.map((r) => r.getBoundingClientRect().bottom - svg.top - 1);
      const rtl = getComputedStyle(band).direction === "rtl";
      const [from, to] = rtl ? [svg.width, 0] : [0, svg.width];
      const f = (v: number) => v.toFixed(1);
      setWires(ends.slice(1).map((y) => `M${from} ${f(ends[0]!)}C${f((from + to) / 2)} ${f(ends[0]!)} ${f((from + to) / 2)} ${f(y)} ${to} ${f(y)}`));
    };
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(draw);
    watch.observe(band);
    return () => watch.disconnect();
  }, [ref, key]);
  return wires;
}
