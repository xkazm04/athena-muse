// The sky (ADR NEXT-sp): she stands small under it, and everything that is on its way stands over her. A group is a
// constellation, a project a star with the ring of its steps round it, brighter the later it was used. From afar only
// what needs the person or moves has its name; going nearer, with the wheel, a press or the keys, a group fills the sky
// and says all of it; nearer still is one project, and the talk about it.

import { type CSSProperties, type PointerEvent, useEffect, useMemo, useReducer, useRef, useState, type WheelEvent } from "react";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { t } from "../../locale/t";
import { onLetters } from "../../theme/letters";
import { useSeated } from "../Switch";
import type { Group, Item } from "./model";
import { type Board, heardOf, Name, Portfolio, useCarries } from "./parts";
import { farPart, lightOf, lineOf, nearBox, nearPart, type Near, type Part, partsFor, pathOf, type Star, standFor } from "./sky";
import { groupWord, lifeWord, newWord, standWord, waitWord } from "./words";

/** So much of the wheel is one step; what was turned before a pause is forgotten; one step is seen before the next. As
 *  between the distances of Home. */
const STEP_PX = 140;
const PAUSE_MS = 260;
const REST_MS = 750;
const LINE_PX = 34;
/** What stands beside the group that comes near goes out of the sky by so many times its way. */
const AWAY = 2.6;
/** What is said of a light may go on over the edge of its part, and stays so far from the edge of the window. */
const EDGE_PX = 40;

export default function Three() {
  useSeated();
  const [near, setNear] = useState<string | null>(null);
  const go = (groups: readonly Group[], by: 1 | -1) => {
    const at = groups.findIndex((g) => g.name === near);
    if (at >= 0) setNear(groups[(at + by + groups.length) % groups.length]!.name);
  };
  return (
    <Portfolio
      version="three"
      follows
      ground={(board) => <Her board={board} near={near !== null} />}
      portrait={() => null}
      back={() => near !== null && (setNear(null), true)}
      keys={(e, board) => {
        if (near === null || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return false;
        go(board.groups, (e.key === "ArrowRight") !== board.mirror ? 1 : -1);
        return true;
      }}
    >
      {(board) => <Sky board={board} near={near} onNear={setNear} onGo={(by) => go(board.groups, by)} />}
    </Portfolio>
  );
}

function Her({ board: { w, h, opened, line }, near }: { board: Board; near: boolean }) {
  const from: Near = opened ? "talk" : near ? "group" : "sky";
  const stand = useMemo(() => standFor(from, w, h, from === "talk" && line ? line : undefined), [from, w, h, line]);
  return <Seat id="home" stand={stand} />;
}

function Sky({ board, near, onNear, onGo }: { board: Board; near: string | null; onNear: (name: string | null) => void; onGo: (by: 1 | -1) => void }) {
  const { groups, w, h, mirror, finds } = board;
  const [letters, grew] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLetters(grew), []);
  const parts = useMemo(() => {
    const boxes = partsFor(groups.length, w, h, mirror);
    return groups.map((g, i) => farPart(g, boxes[i]!, finds));
    // `letters`: the heights hold them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, w, h, mirror, finds, letters]);
  const open = finds ? undefined : groups.find((g) => g.name === near);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const close = useMemo(() => open && nearPart(open, nearBox(w, h, mirror)), [open, w, h, mirror, letters]);
  const middle = open && parts[groups.indexOf(open)]!.box;
  // what is not near goes out of the sky, away from what comes
  const away = (x: number, y: number): [number, number] => (middle ? [x + (x - middle.x - middle.w / 2) * AWAY, y + (y - middle.y - middle.h / 2) * AWAY] : [x, y]);
  const wheel = useNearer((by, target) => {
    if (by > 0) return near !== null ? onNear(null) : undefined;
    const star = target.closest<HTMLElement>("[data-project]")?.dataset.project;
    if (open) {
      if (star) board.open(star, target.closest("[data-project]"));
      return;
    }
    const group = star ? groups.find((g) => g.items.some((i) => i.id === star)) : groups.find((g) => g.name === target.closest<HTMLElement>("[data-group]")?.dataset.group);
    if (group) onNear(group.name);
  });
  const her = useHer((s) => s.her);
  const look = (e: PointerEvent) => {
    const star = (e.target as Element).closest?.("[data-project], [data-group]");
    her?.look(star ? [e.clientX, e.clientY] : "you");
  };

  const now = close && nearBox(w, h, mirror);
  const tall = close && now && close.box.h > now.h + 1;
  const ly = lineOf(h);
  return (
    <div className="lm-pp-projects-three" data-near={open ? "" : undefined} data-tall={tall ? "" : undefined} onWheel={tall ? undefined : wheel} onPointerOver={look} onPointerLeave={() => her?.look("you")} style={{ "--lm-pp-sky-line": `${ly}px` } as CSSProperties}>
      <div className="lm-pp-projects-three__all" style={tall ? { blockSize: close.box.y + close.box.h } : undefined}>
        <svg className="lm-pp-projects-three__lines" key={open ? `near ${open.name}` : "far"} aria-hidden="true">
          {(close ? [close] : parts).map((part) => (
            <path key={part.name} d={pathOf(part, (x) => (mirror ? w - x : x))} />
          ))}
        </svg>
        {groups.map((group, i) => {
          const part = open === group ? close! : parts[i]!;
          const gone = !!open && open !== group;
          return <Constellation key={group.name} group={group} part={part} board={board} near={open === group} gone={gone} away={gone ? away : undefined} onNear={() => onNear(open === group ? null : group.name)} />;
        })}
      </div>
      {open ? (
        <nav className="lm-pp-projects-three__ways">
          <button type="button" title={t("pp.projects.sky.back")} onClick={() => onNear(null)}>
            <span aria-hidden="true">{mirror ? "›" : "‹"}</span> {t("pp.projects.sky")}
          </button>
          {groups.length > 1 ? (
            <button type="button" onClick={() => onGo(1)}>
              <bdi>{groupWord(groups[(groups.indexOf(open) + 1) % groups.length]!.name)}</bdi> <span aria-hidden="true">{mirror ? "‹" : "›"}</span>
            </button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

type Away = (x: number, y: number) => [number, number];
const placed = (x: number, y: number, mirror: boolean): CSSProperties => ({ translate: `${mirror ? -x : x}px ${y}px` });
/** A star stands on its point, however high the words beside it are. */
const lit = (x: number, y: number, mirror: boolean): CSSProperties => ({ translate: `${mirror ? -x : x}px calc(${y}px - 50%)` });

function Constellation({ group, part, board, near, gone, away, onNear }: { group: Group; part: Part; board: Board; near: boolean; gone: boolean; away?: Away; onNear: () => void }) {
  const { mirror } = board;
  const { box } = part;
  const at = (x: number, y: number) => (away ? away(x, y) : ([x, y] as const));
  const [x, y] = at(box.x, box.y);
  const name = groupWord(group.name);
  const stars = new Map(part.stars.map((s) => [s.id, s]));
  return (
    <section className="lm-pp-projects-three__group" data-near={near ? "" : undefined} data-gone={gone ? "" : undefined} data-tight={part.tight ? "" : undefined} aria-label={name}>
      <span className="lm-pp-projects-three__part" data-group={group.name || undefined} style={{ ...placed(x, y, mirror), inlineSize: box.w, blockSize: box.h }} />
      <button type="button" className="lm-pp-projects-three__name" data-group={group.name || undefined} disabled={gone} aria-expanded={near} aria-label={near ? t("pp.projects.sky.back") : t("pp.projects.sky.near", { name, n: group.items.length })} style={{ ...placed(x, y, mirror), maxInlineSize: box.w - 14 }} onClick={onNear}>
        <b dir="auto">{name}</b>
        {near ? <small>{t("pp.projects.find.found", { n: group.items.length })}</small> : null}
      </button>
      {group.items.map((item) => {
        const star = stars.get(item.id)!;
        const [sx, sy] = at(star.x, star.y);
        return <Project key={item.id} item={item} star={star} at={lit(sx, sy, mirror)} board={board} group={group.name} gone={gone} />;
      })}
    </section>
  );
}

function Project({ item, star, at, board, group, gone }: { item: Item; star: Star; at: CSSProperties; board: Board; group: string; gone: boolean }) {
  const carry = useCarries();
  const news = [waitWord(item), newWord(item)].filter(Boolean);
  const how = news.join(" · ") || lifeWord(item, board.now);
  // what stood in brackets behind the name stands behind the shorter of the two lines, where it has room
  const above = item.name.length * BOLD < how.length;
  return (
    <button
      type="button"
      className="lm-pp-projects-three__project"
      data-project={item.id}
      data-life={item.life}
      data-says={star.says || undefined}
      disabled={gone}
      aria-label={heardOf(item, how)}
      style={{ ...at, "--lm-pp-light": lightOf(item, board.now) } as CSSProperties}
      onClick={(e) => board.open(item.id, e.currentTarget)}
      {...carry(item, group)}
    >
      <Light item={item} />
      <span className="lm-pp-projects-three__words" style={{ "--lm-pp-wide": `${star.w || board.w - star.x - EDGE_PX}px`, "--lm-pp-free": `${board.w - star.x - EDGE_PX}px` } as CSSProperties}>
        <Name item={star.says === "all" || (star.says && above) ? item : { name: item.name, mark: "" }} flies />
        {star.says ? (
          <small>
            {news.length > 1 ? news.map((x, i) => <span key={x}>{i ? `· ${x}` : x} </span>) : <span>{how}</span>} {star.says === "name" && !above ? <bdi>{item.mark}</bdi> : null}
          </small>
        ) : null}
        {star.says === "all" && item.life !== "over" && item.life !== "asleep" ? (
          <span className="lm-pp-projects-three__stand" dir={item.stand ? "auto" : undefined}>
            {standWord(item)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** A letter of a name is about so much wider than one of the line under it. */
const BOLD = 1.12;
/** From one step of a ring to the next, in degrees. */
const GAP = 16;
/** A star, and round it its road: a whole arc is done, the bright one is now, a dotted one is ahead. */
function Light({ item: { steps } }: { item: Item }) {
  const each = 360 / Math.max(1, steps.length);
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(15 * Math.cos(a)).toFixed(2)} ${(15 * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <svg className="lm-pp-projects-three__star" viewBox="-20 -20 40 40" aria-hidden="true">
      {steps.length === 1 ? (
        <circle r="15" data-state={steps[0]!.state} />
      ) : (
        steps.map((s, i) => <path key={i} data-state={s.state} d={`M${at((i - 0.5) * each + GAP / 2)}A15 15 0 ${each - GAP > 180 ? 1 : 0} 1 ${at((i + 0.5) * each - GAP / 2)}`} />)
      )}
      <circle className="lm-pp-projects-three__core" />
    </svg>
  );
}

/** The wheel goes nearer to what the hand is on, and back. */
function useNearer(go: (by: 1 | -1, target: Element) => void): (e: WheelEvent) => void {
  const turned = useRef({ by: 0, at: 0, rests: 0 });
  return (e) => {
    const now = e.timeStamp;
    const is = turned.current;
    if (now < is.rests) return;
    if (now - is.at > PAUSE_MS) is.by = 0;
    is.at = now;
    is.by += e.deltaMode ? e.deltaY * LINE_PX : e.deltaY;
    if (Math.abs(is.by) < STEP_PX) return;
    go(is.by > 0 ? 1 : -1, e.target as Element);
    turned.current = { by: 0, at: now, rests: now + REST_MS };
  };
}
