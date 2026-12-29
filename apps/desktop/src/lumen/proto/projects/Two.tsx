// The sky (ADR NEXT-sp): a night in depth, and in it every project a star. A kind is a constellation in the figure of an
// everyday thing, in its own place from day to day; a star is as bright as its project is alive, the small ones round it
// are its steps, and amber waits for the person. Only the constellations and what waits have their names there: the others
// say theirs when they are pointed at, reached with the arrows or looked for. Going nearer, a constellation takes the
// window and says all of it; nearer still is one project, and the talk about it. She stands small under it.

import { type CSSProperties, forwardRef, memo, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type WheelEvent } from "react";
import { localKey } from "../../../lib/local";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { t } from "../../locale/t";
import { onLetters } from "../../theme/letters";
import { useHome } from "../../home/store";
import { useSeated } from "../Switch";
import { FIELD, figureOf } from "./figures";
import { useHand } from "./hand";
import type { Group, Item } from "./model";
import { type Board, heardOf, Name, Portfolio, Road } from "./parts";
import { type Box, byAge, groundOf, isPlaces, lightOf, lineOf, lineWide, nameWide, nearOf, type NearPart, type Part, type Place, placesFor, skyOf, standFor, type Star } from "./sky";
import { groupWord, lifeWord, newWord, standWord, waitWord } from "./words";

/** So much of the wheel is one step; what was turned before a pause is forgotten; one step is seen before the next. As
 *  between the distances of Home. */
const STEP_PX = 140;
const PAUSE_MS = 260;
const REST_MS = 750;
const LINE_PX = 34;
/** What stands beside the constellation that comes near goes out of the sky by so many times its way. */
const AWAY = 2.4;
/** From so far the hand still means a star. */
const REACH_PX = 24;
/** Words end so far before the edge of the window. */
const EDGE_PX = 50;
/** While something is looked for, so many names stand on the sky at most. */
const NAMES_MOST = 24;
/** So many of those that wait say their name by themselves, the first ones of Home whose name lies on nothing; the light of
 *  the others says that they wait, and they are named when they or their constellation are pointed at. */
const SAID_MOST = 6;
/** How much larger each depth of the ground is seen from near, and how far it goes with the hand, in px. */
const NEARER = [1.04, 1.1, 1.2, 1.4];
const LEANS = [2, 4, 8, 15];

const KEY = "athena.lumen.sky";
/** Whose each place of the sky is, kept on this computer: a person learns where home is. */
function usePlaces(groups: readonly Group[]): Place[] {
  const kinds = byAge(groups).join("\n");
  return useMemo(() => {
    let kept: Place[] = [];
    try {
      const was: unknown = JSON.parse(window.localStorage.getItem(localKey(KEY)) ?? "[]");
      if (isPlaces(was)) kept = was;
    } catch {
      // nothing readable is kept: the places are given anew, by age
    }
    const is = placesFor(kept, kinds.split("\n"));
    try {
      window.localStorage.setItem(localKey(KEY), JSON.stringify(is));
    } catch {
      // by age they are the same next time, as long as no kind goes
    }
    return is;
  }, [kinds]);
}

export default function Two() {
  useSeated();
  const [near, setNear] = useState<string | null>(null);
  const night = useRef<HTMLDivElement>(null);
  const ground = (board: Board) => (
    <>
      <Her board={board} />
      <Night ref={night} w={board.w} h={board.h} near={near !== null} />
    </>
  );
  return (
    <Portfolio version="two" follows ground={ground} back={() => setNear(null)}>
      {(board) => <Sky board={board} near={near} onNear={setNear} night={night} />}
    </Portfolio>
  );
}

function Her({ board: { w, h, opened, line } }: { board: Board }) {
  const stand = useMemo(() => standFor(opened !== null, w, h, opened !== null && line ? line : undefined), [opened, w, h, line]);
  return <Seat id="home" stand={stand} />;
}

function Sky({ board, near, onNear, night }: { board: Board; near: string | null; onNear: (name: string | null) => void; night: RefObject<HTMLDivElement> }) {
  const { groups, w, h, mirror, lit } = board;
  const [letters, grew] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLetters(grew), []);
  const places = usePlaces(groups);
  // who waits, in Home's order
  const waits = useHome((s) => s.view?.waits);
  const order = useMemo(() => {
    const at = new Map<string, number>();
    for (const { space_id } of waits ?? []) if (!at.has(space_id)) at.set(space_id, at.size);
    const all = groups.flatMap((g) => g.items.filter((i) => i.life === "waits"));
    all.sort((a, b) => (at.get(a.id) ?? at.size) - (at.get(b.id) ?? at.size) || b.used - a.used);
    return new Map(all.map((i, n) => [i.id, n]));
  }, [waits, groups]);
  const parts = useMemo(() => {
    let named = 0;
    return skyOf(groups, places, w, h, mirror, (i) => (lit ? (lit.has(i.id) && named++ < NAMES_MOST ? 0 : null) : (order.get(i.id) ?? null)), !!lit);
    // `letters`: the words' sizes hold them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, places, w, h, mirror, lit, order, letters]);
  const later = useMemo(() => {
    const all = parts.flatMap((p) => p.stars.flatMap((s) => (s.words ? [s.id] : [])));
    return new Set(all.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)).slice(SAID_MOST));
  }, [parts, order]);
  const open = groups.find((g) => g.name === near);
  const far = open && parts.find((p) => p.name === open.name);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const close = useMemo(() => open && far && nearOf(open, far, w, h), [open, far, w, h, letters]);
  const middle = far && { x: far.cell.x + far.cell.w / 2, y: far.cell.y + far.cell.h / 2 };

  const marks = useMemo(() => (close ? close.stars : parts.flatMap((p) => p.stars)), [close, parts]);
  const kindAt = (x: number, y: number) => (close ? null : (parts.find(({ cell: c }) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)?.name ?? null));
  const { at, over, field } = useHand(board, marks, REACH_PX, kindAt, onNear);
  const wheel = useNearer((by) => {
    if (by > 0) return onNear(null);
    if (at !== null && close) return board.open(at, document.querySelector(`[data-project="${CSS.escape(at)}"]`));
    if (!close && over !== null) onNear(over);
  });
  /** Something is looked for, and it is not in this one. */
  const dark = (group: Group) => !!lit && !group.items.some((i) => lit.has(i.id));
  const her = useHer((s) => s.her);
  // the ground leans with the hand, the nearer the further: it is the only thing that moves by itself here
  const lean = (name: string, value: string) => night.current?.style.setProperty(name, value);
  const look = (e: PointerEvent) => {
    field.onPointerMove(e);
    lean("--lm-pp-lean-x", (0.5 - e.clientX / w).toFixed(3));
    lean("--lm-pp-lean-y", (0.5 - e.clientY / h).toFixed(3));
    her?.look(over !== null || at !== null ? [e.clientX, e.clientY] : "you");
  };
  // it comes nearer where the constellation is, and goes back from there
  const [mx, my] = [middle?.x, middle?.y];
  useLayoutEffect(() => {
    if (mx === undefined) return;
    lean("--lm-pp-to-x", `${mx}px`);
    lean("--lm-pp-to-y", `${my}px`);
  }, [mx, my]); // eslint-disable-line react-hooks/exhaustive-deps -- `night` is one element
  return (
    <div
      {...field}
      className="lm-pp-projects-two"
      // all of it stands by the window's own left; the words in it are read their own way
      dir="ltr"
      data-near={close ? "" : undefined}
      data-means={at !== null || (over !== null && !close) ? "" : undefined}
      onWheel={wheel}
      onPointerMove={look}
      onPointerLeave={() => {
        field.onPointerLeave();
        her?.look("you");
      }}
      style={{ "--lm-pp-sky-line": `${lineOf(h)}px` } as CSSProperties}
    >
      <svg className="lm-pp-projects-two__lines" aria-hidden="true">
        {parts.map((part) => (
          <Lines key={part.name} part={part} box={part === far && close ? close.box : middle ? away(part.box, middle) : part.box} near={part === far} gone={!!close && part !== far} dark={!close && dark(groups.find((g) => g.name === part.name)!)} seen={over === part.name || part === far} />
        ))}
      </svg>
      {groups.map((group) => {
        const part = parts.find((p) => p.name === group.name);
        if (!part) return null;
        const is = part === far && close ? close : part;
        const gone = !!close && part !== far;
        return <Constellation key={group.name} group={group} part={is} board={board} at={at} gone={gone} back={!close && (over !== null ? over !== group.name : dark(group))} hushed={(id) => !lit && over !== group.name && later.has(id)} from={gone ? middle : undefined} onNear={() => onNear(near === group.name ? null : group.name)} />;
      })}
      {close ? <Leaders part={close} group={open!} at={at} /> : null}
      {close ? <Ways board={board} places={places} near={near!} onNear={onNear} /> : null}
    </div>
  );
}

/** Where a box goes when the sky comes nearer at another place. */
const away = (box: Box, to: { x: number; y: number }): Box => {
  const by = AWAY;
  return { x: to.x + (box.x - to.x) * by, y: to.y + (box.y - to.y) * by, w: box.w * by, h: box.h * by };
};

/** The night is there before the first project is, and behind the talk about one. */
const Night = memo(
  forwardRef<HTMLDivElement, { w: number; h: number; near: boolean }>(function Night({ w, h, near }, ref) {
    const depths = useMemo(() => groundOf(w, h), [w, h]);
    return (
      <div ref={ref} className="lm-pp-projects-two__ground" aria-hidden="true" style={{ "--lm-pp-sky-line": `${lineOf(h)}px` } as CSSProperties}>
        <span className="lm-pp-projects-two__milk" />
        {depths.map(({ px, light, path }, i) => (
          <svg key={px} style={{ "--lm-pp-star": `${px}px`, "--lm-pp-shines": light, "--lm-pp-nearer": near ? NEARER[i] : 1, "--lm-pp-leans": `${LEANS[i]}px` } as CSSProperties}>
            <path d={path} />
          </svg>
        ))}
      </div>
    );
  }),
);

/** The lines of a constellation, the small stars at the joints nobody has a project in, and the breath of the thing. */
function Lines({ part, box, near, gone, dark, seen }: { part: Part; box: Box; near: boolean; gone: boolean; dark: boolean; seen: boolean }) {
  if (!part.figure) return null;
  const { path, breath, joints } = figureOf(part.figure);
  const free = joints.slice(part.stars.length).map(([x, y]) => `M${x * FIELD.w} ${y * FIELD.h}h0`).join("");
  return (
    <g data-near={near ? "" : undefined} data-gone={gone ? "" : undefined} data-dark={dark ? "" : undefined} data-seen={seen ? "" : undefined} style={{ transform: `translate(${box.x + box.w / 2}px, ${box.y + box.h / 2}px) rotate(${near ? 0 : part.tilt}deg) scale(${box.w / FIELD.w}, ${box.h / FIELD.h}) translate(${-FIELD.w / 2}px, ${-FIELD.h / 2}px)` }}>
      <path data-is="breath" d={breath} />
      <path data-is="line" d={path} />
      <path data-is="joint" d={free} />
    </g>
  );
}

/** From near, a line leads from every star to what is said of it. */
function Leaders({ part, group, at }: { part: NearPart; group: Group; at: string | null }) {
  const waits = new Set(group.items.filter((i) => i.life === "waits").map((i) => i.id));
  return (
    <svg className="lm-pp-projects-two__leaders" aria-hidden="true">
      {part.stars.map(({ id, x, y, words: s }) => {
        if (!s) return null;
        const [ex, ey] = [s.side === "left" ? s.x + s.w + 8 : s.x - 8, s.y + s.h / 2];
        const knee = ex + (x - ex) * 0.32;
        return <path key={id} data-waits={waits.has(id) ? "" : undefined} data-at={at === id ? "" : undefined} d={`M${ex.toFixed(1)} ${ey.toFixed(1)}H${knee.toFixed(1)}L${(x + (ex - x) * 0.05).toFixed(1)} ${(y + (ey - y) * 0.05).toFixed(1)}`} />;
      })}
    </svg>
  );
}

function Constellation({ group, part, board, at, gone, back, hushed, from, onNear }: { group: Group; part: Part | NearPart; board: Board; at: string | null; gone: boolean; back: boolean; hushed: (id: string) => boolean; from?: { x: number; y: number }; onNear: () => void }) {
  const near = "loud" in part;
  const name = groupWord(group.name);
  const to = (x: number, y: number) => (from ? [from.x + (x - from.x) * AWAY, from.y + (y - from.y) * AWAY] : [x, y]);
  const stars = new Map(part.stars.map((s) => [s.id, s]));
  const [tx, ty] = to(part.title.x, part.title.y);
  return (
    <section className="lm-pp-projects-two__group" data-near={near ? "" : undefined} data-gone={gone ? "" : undefined} data-back={back ? "" : undefined} aria-label={name}>
      <span className="lm-pp-projects-two__part" data-group={group.name || undefined} style={{ insetInlineStart: part.cell.x, insetBlockStart: part.cell.y, inlineSize: part.cell.w, blockSize: part.cell.h }} />
      <button type="button" className="lm-pp-projects-two__name" data-group={group.name} disabled={gone} aria-expanded={near} aria-label={near ? t("pp.projects.sky.back") : t("pp.projects.sky.near", { name, n: group.items.length })} style={{ transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%)` }} onClick={onNear}>
        <span dir={board.mirror ? "rtl" : "ltr"}>
          <b dir="auto">{name}</b> {near ? <small>{t("pp.projects.find.found", { n: group.items.length })}</small> : null}
        </span>
      </button>
      {group.items.map((item) => {
        const star = stars.get(item.id)!;
        const [x, y] = to(star.x, star.y);
        const says = near && star.words ? part[item.life === "waits" || item.life === "moves" ? "loud" : "quiet"] : undefined;
        return <Project key={item.id} item={item} star={star} x={x!} y={y!} board={board} says={says} hushed={!near && hushed(item.id)} at={at === item.id} gone={gone} dim={!!board.lit && !board.lit.has(item.id)} />;
      })}
    </section>
  );
}

function Project({ item, star, x, y, board, says, hushed, at, gone, dim }: { item: Item; star: Star; x: number; y: number; board: Board; says?: "all" | "line" | "name"; hushed: boolean; at: boolean; gone: boolean; dim: boolean }) {
  const { mirror, now, w } = board;
  const news = [waitWord(item), newWord(item)].filter(Boolean).join(" · ");
  const how = news || lifeWord(item, now);
  const { words } = star;
  const step = item.steps[item.now]?.text;
  // what is said only when it is asked for stands on the side with more room
  const more = `${how}${step ? ` · ${step}` : ""}`;
  const side = words?.side ?? (w - x < Math.max(nameWide(item), lineWide(more)) + EDGE_PX ? "left" : "right");
  const place: CSSProperties = words
    ? {
        ...(side === "left" ? { insetInlineEnd: star.x - words.x - words.w } : { insetInlineStart: words.x - star.x }),
        insetBlockStart: words.y - star.y,
        minBlockSize: words.h,
        // the one that is asked says more, and takes the room for it
        ...(says ? { inlineSize: words.w } : at ? {} : { maxInlineSize: words.w }),
      }
    : {};
  return (
    <button
      type="button"
      className="lm-pp-projects-two__project"
      data-project={item.id}
      data-life={item.life}
      data-at={at ? "" : undefined}
      data-dim={dim ? "" : undefined}
      data-named={words ? "" : undefined}
      data-says={says}
      data-hushed={hushed && !at ? "" : undefined}
      disabled={gone}
      tabIndex={at || item.life === "waits" || says ? 0 : -1}
      aria-label={heardOf(item, how)}
      style={{ transform: `translate(${x}px, ${y}px)`, "--lm-pp-light": lightOf(item, now) } as CSSProperties}
    >
      <Light item={item} />
      {words || at ? (
        <span key={says ?? "far"} className="lm-pp-projects-two__words" data-side={side} style={place}>
          <span dir={mirror ? "rtl" : "ltr"}>
            <span className="lm-pp-projects-two__head">
              <Name item={item} flies />
              {says ? <Road steps={item.steps} waits={item.life === "waits"} /> : null}
            </span>
            {says && says !== "name" ? (
              <span className="lm-pp-projects-two__stand" dir={item.stand ? "auto" : undefined}>
                {standWord(item)}
              </span>
            ) : null}
            {!says || (at && says === "name") ? (
              <small dir="auto">{more}</small>
            ) : null}
          </span>
        </span>
      ) : null}
    </button>
  );
}

/** The first step stands so far before the hour of three, in degrees: none of them lies on a ray. */
const TURN = 68;
/** A star, and round it its steps: the bright ones are done, the one with a light of its own is now, and what is ahead is
 *  hardly there. What is over has none any more. */
function Light({ item: { steps, life } }: { item: Item }) {
  const by = 360 / Math.max(3, steps.length);
  return (
    <svg className="lm-pp-projects-two__star" viewBox="-20 -20 40 40" aria-hidden="true">
      <circle data-is="glow" r="19" />
      {life === "over" ? null : (
        <g data-is="steps">
          {steps.map((s, i) => {
            const a = ((i * by - TURN) * Math.PI) / 180;
            return <circle key={i} data-state={s.state} cx={(13 * Math.cos(a)).toFixed(2)} cy={(13 * Math.sin(a)).toFixed(2)} />;
          })}
        </g>
      )}
      <path data-is="rays" d="M0-19 1.1 0 0 19-1.1 0ZM-19 0 0-1.1 19 0 0 1.1Z" />
      <circle data-is="core" />
    </svg>
  );
}

function Ways({ board: { groups, mirror }, places, near, onNear }: { board: Board; places: readonly Place[]; near: string; onNear: (name: string | null) => void }) {
  const there = places.filter((p) => groups.some((g) => g.name === p.name));
  const next = there[(there.findIndex((p) => p.name === near) + 1) % there.length];
  return (
    <nav className="lm-pp-projects-two__ways" dir={mirror ? "rtl" : "ltr"}>
      <button type="button" title={t("pp.projects.sky.back")} onClick={() => onNear(null)}>
        <span aria-hidden="true">{mirror ? "›" : "‹"}</span> {t("pp.projects.sky")}
      </button>
      {there.length > 1 && next ? (
        <button type="button" onClick={() => onNear(next.name)}>
          <bdi>{groupWord(next.name)}</bdi> <span aria-hidden="true">{mirror ? "‹" : "›"}</span>
        </button>
      ) : null}
    </nav>
  );
}

/** The wheel goes nearer to what the hand is on, and back. */
function useNearer(go: (by: 1 | -1) => void): (e: WheelEvent) => void {
  const turned = useRef({ by: 0, at: 0, rests: 0 });
  return (e) => {
    const now = e.timeStamp;
    const is = turned.current;
    if (now < is.rests) return;
    if (now - is.at > PAUSE_MS) is.by = 0;
    is.at = now;
    is.by += e.deltaMode ? e.deltaY * LINE_PX : e.deltaY;
    if (Math.abs(is.by) < STEP_PX) return;
    go(is.by > 0 ? 1 : -1);
    turned.current = { by: 0, at: now, rests: now + REST_MS };
  };
}
