// The sky (ADR 0197): one night over a horizon, and in it every project a star. A kind is a constellation in the
// figure of an everyday thing, in its own place from day to day. A star is as bright as its project is alive, has rays
// when it moved this week, and its road goes round it as far as it is walked; amber with eight rays waits for the
// person, and says its name. There is one sky and one camera: going nearer, a constellation takes the window; nearer
// still its star becomes the place of its road that is now, and the talk is about it. She stands on the horizon and
// says what one looks at: the sky itself has only names.
//
// The light is one canvas (paint.ts). The page over it has the names, and a button for every star: what a hand, a key
// or a screen reader needs.

import { type CSSProperties, Fragment, memo, type MutableRefObject, type PointerEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type WheelEvent } from "react";
import { localKey } from "../../../lib/local";
import { Material } from "../../her/Material";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { t } from "../../locale/t";
import { Later } from "../../motion/turns";
import { onLetters } from "../../theme/letters";
import { type Letter, lettersOf, openSent, useSent } from "../../sent/store";
import { cameWord } from "../../sent/words";
import { useHand } from "./hand";
import type { Group, Item } from "./model";
import { billedWord, inMoney, moneyOf, moneySum, useSpending } from "./money";
import { draws, type Leader, type PaintPart, Painter } from "./paint";
import { type Board, heardOf, Name, Portfolio, useTold } from "./Portfolio";
import { byAge, type Cam, COUNTED, groundOf, inTime, isPlaces, lineOf, lookOf, nearOf, type NearPart, type Part, type Place, placesFor, saidBox, type Says, skyOf, standFor, talkCam, titleBox, type Wide, WHOLE, type Words, wordsIn } from "./sky";
import { groupWord, lifeWord, newWord, standWord, waitWord } from "./words";

/** So much of the wheel is one step; what was turned before a pause is forgotten; one step is seen before the next. As
 *  between the distances of Home. */
const STEP_PX = 140;
const PAUSE_MS = 260;
const REST_MS = 750;
const LINE_PX = 34;
/** From so far the hand still means a star. */
const REACH_PX = 24;
/** While something is looked for, so many names stand on the sky at most. */
const NAMES_MOST = 24;

const KEY = "athena.lumen.sky";
/** Whose each place of the sky is, kept on this computer: a person learns where home is. `first`: nothing was kept, so
 *  nobody has seen these figures. */
function usePlaces(groups: readonly Group[]): { places: Place[]; first: boolean } {
  const kinds = byAge(groups).join("\n");
  return useMemo(() => {
    let kept: Place[] = [];
    try {
      const was: unknown = JSON.parse(window.localStorage.getItem(localKey(KEY)) ?? "[]");
      if (isPlaces(was)) kept = was;
    } catch {
      // nothing readable is kept: the places are given anew, by age
    }
    const places = placesFor(kept, kinds.split("\n"));
    try {
      window.localStorage.setItem(localKey(KEY), JSON.stringify(places));
    } catch {
      // by age they are the same next time, as long as no kind goes
    }
    return { places, first: !kept.length };
  }, [kinds]);
}

export function ProjectsPlace() {
  const [near, setNear] = useState<string | null>(null);
  const sky = useRef<Painter | null>(null);
  const ground = (board: Board) => (
    <>
      <Her board={board} />
      <Night sky={sky} w={board.w} h={board.h} />
      <Material />
    </>
  );
  const lengths = ({ w, h }: Board): CSSProperties => {
    const said = saidBox(w, h);
    return { "--lm-portfolio-line": `${lineOf(h)}px`, "--lm-portfolio-said-x": `${said.x}px`, "--lm-portfolio-said-w": `${said.w}px` } as CSSProperties;
  };
  return (
    <Portfolio ground={ground} lengths={lengths} back={() => setNear(null)}>
      {(board) => (
        // the night, she and the line stand first; where every star and name stands is worked out in the picture after
        <Later>
          <Sky board={board} near={near} onNear={setNear} sky={sky} />
        </Later>
      )}
    </Portfolio>
  );
}

function Her({ board: { w, h, opened, line } }: { board: Board }) {
  const stand = useMemo(() => standFor(opened !== null, w, h, opened !== null && line ? line : undefined), [opened, w, h, line]);
  return <Seat id="home" stand={stand} />;
}

/** The night is there before the first project is, and behind the talk about one: one canvas, and the horizon. */
const Night = memo(function Night({ sky, w, h }: { sky: MutableRefObject<Painter | null>; w: number; h: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ground = useMemo(() => groundOf(w, h), [w, h]);
  useLayoutEffect(() => {
    const painter = new Painter(canvas.current!);
    sky.current = painter;
    // another palette, another light, another tier: the same sky in other inks
    const seen = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => painter.colours());
    seen?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette", "data-theme", "data-tier", "data-motion"] });
    return () => {
      seen?.disconnect();
      painter.end();
      sky.current = null;
    };
  }, [sky]);
  useLayoutEffect(() => sky.current?.size(w, h, lineOf(h), ground), [sky, w, h, ground]);
  return (
    <div className="lm-sky__ground" aria-hidden="true">
      <canvas ref={canvas} className="lm-sky__light" />
      <i className="lm-sky__horizon" />
    </div>
  );
});

/** The words that were measured, each in its face, and how wide they were found. When a face comes that was not there
 *  yet, the same words are measured again: only where one of them is of another width now is the sky laid out anew. */
const WIDTHS = new Map<string, number>();
let faces = 0;

/** How wide the words of the sky are, measured in the letters they are set in; counted where nothing can be measured. */
function measured(probe: HTMLElement | null): { wide: Wide; as: string } {
  const c = draws() ? document.createElement("canvas").getContext("2d") : null;
  const fonts = [...(probe?.children ?? [])].map((el) => {
    const css = getComputedStyle(el);
    // each part by itself: the short form of all of them is empty where a language has its own way with letters
    return { font: css.fontSize ? `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}` : "", spaced: parseFloat(css.letterSpacing) || 0, row: Math.ceil(parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.25) };
  });
  if (!c || fonts.length < 3 || !fonts[0]!.font) return { wide: COUNTED, as: "counted" };
  const width = (font: string, spaced: number, text: string) => {
    c.font = font;
    return Math.ceil(c.measureText(text).width + spaced * text.length) + 1;
  };
  let other = false;
  for (const [key, was] of [...WIDTHS]) {
    const [font, spaced, text] = key.split("\n") as [string, string, string];
    const is = width(font, Number(spaced), text);
    if (is === was) continue;
    WIDTHS.set(key, is);
    other = true;
  }
  if (other) faces++;
  const of = (n: number) => (text: string) => {
    const key = `${fonts[n]!.font}\n${fonts[n]!.spaced}\n${text}`;
    let is = WIDTHS.get(key);
    if (is === undefined) WIDTHS.set(key, (is = width(fonts[n]!.font, fonts[n]!.spaced, text)));
    return is;
  };
  return { wide: { kind: of(0), name: of(1), mark: of(2), rows: { kind: fonts[0]!.row, name: fonts[1]!.row, mark: fonts[2]!.row } }, as: `${fonts.map((f) => `${f.font} ${f.spaced} ${f.row}`).join("|")} ${faces}` };
}

function useWide(probe: RefObject<HTMLElement>, again: unknown): { wide: Wide; as: string } | null {
  const [is, setIs] = useState<{ wide: Wide; as: string } | null>(null);
  const [came, come] = useReducer((n: number) => n + 1, 0);
  // letters that come later are as wide as they are, not as the ones that stood in for them
  useEffect(() => {
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    fonts?.addEventListener?.("loadingdone", come);
    return () => fonts?.removeEventListener?.("loadingdone", come);
  }, []);
  useLayoutEffect(() => {
    const now = measured(probe.current);
    setIs((was) => (was?.as === now.as ? was : now));
  }, [probe, again, came]);
  return is;
}

/** The sky as it was laid out, kept while the window is open: coming back to the page lays nothing out again. */
const LAID = new Map<string, Part[]>();
const LAID_MOST = 4;

function Sky({ board, near, onNear, sky }: { board: Board; near: string | null; onNear: (name: string | null) => void; sky: MutableRefObject<Painter | null> }) {
  const { w, h, mirror, lit, now, opened } = board;
  const shown = useSpending((s) => s.shown);
  const spent = useSpending((s) => s.by);
  const groups = useMemo(() => (shown ? inMoney(board.groups, spent) : board.groups), [board.groups, shown, spent]);
  const [letters, grew] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLetters(grew), []);
  const probe = useRef<HTMLSpanElement>(null);
  const letter = useWide(probe, `${letters} ${w} ${h}`);
  const wide = letter?.wide ?? null;
  const { places, first } = usePlaces(groups);
  const items = useMemo(() => new Map(groups.flatMap((g) => g.items.map((i) => [i.id, i] as const))), [groups]);

  const { items: received, seen: openedOnes, form } = useSent();
  const sent = useMemo(() => new Map(form === "stars" ? lettersOf(received, openedOnes).map((x) => [x.space_id, x] as const) : []), [received, openedOnes, form]);
  // a project somebody sent something new about says its name, too
  const news = [...sent.values()].filter((x) => x.fresh).map((x) => x.space_id).join();

  // who waits says its name. The oldest chooses its place first: that does not change from day to day, so a name
  // stays where one has seen it as long as the same ones wait
  const says = useMemo(() => {
    const said = new Map<string, number>();
    if (lit) {
      for (const g of groups) for (const i of g.items) if (lit.has(i.id) && said.size < NAMES_MOST) said.set(i.id, 0);
      return said;
    }
    // while the sky shows what it all costs, everything that has a figure says it
    for (const [n, i] of inTime(groups.flatMap((g) => g.items.filter((x) => (shown ? moneyOf(spent.get(x.id)) : x.life === "waits" || news.includes(x.id))))).entries()) said.set(i.id, n);
    return said;
  }, [groups, lit, shown, spent, news]);

  // where everything stands is worked out when a project comes, goes or waits, and not with every minute that passes
  const shape = [w, h, mirror, places.map((p) => `${p.name}:${p.figure}`).join(), groups.map((g) => `${g.name}=${inTime(g.items).map((i) => (says.has(i.id) ? `${i.id}/${says.get(i.id)}/${i.name}${i.mark}${i.costs ?? ""}` : i.id)).join()}`).join("|")].join("\n");
  const life = useRef({ groups, says });
  life.current = { groups, says };
  const parts = useMemo(() => {
    if (!letter) return [];
    const key = `${shape}\n${letter.as}`;
    const kept = LAID.get(key);
    if (kept) return kept;
    const { groups: all, says: said } = life.current;
    const is = skyOf(all, places, w, h, mirror, (i) => said.get(i.id) ?? null, letter.wide);
    if (LAID.size >= LAID_MOST) LAID.delete(LAID.keys().next().value!);
    LAID.set(key, is);
    return is;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` says all of it
  }, [shape, letter]);
  // a star looks another way when its project does: not with every minute that passes
  const looks = useMemo(() => new Map([...items].map(([id, item]) => [id, { ...lookOf(item, now), money: moneyOf(spent.get(id)) }] as const)), [items, now, spent]);
  const looked = [...looks].map(([id, l]) => `${id}${l.tone}${l.light.toFixed(2)}${l.rays}${l.steps}${l.done}${l.now}${l.going ? 1 : 0}${l.money ? `${l.money.share?.toFixed(3)}` : ""}`).join();
  const scene = useMemo(
    () => parts.map((p): PaintPart => ({ name: p.name, figure: p.figure, box: p.box, tilt: p.tilt, ring: p.ring, words: [titleBox(p, wide ?? COUNTED), ...p.stars.flatMap((s) => s.words ?? [])], stars: p.stars.flatMap((s) => (looks.has(s.id) ? [{ id: s.id, x: s.x, y: s.y, look: looks.get(s.id)!, lead: s.words?.lead ?? null }] : [])) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `looked` says what of the looks counts
    [parts, looked, wide],
  );

  const open = groups.find((g) => g.name === near);
  const far = open && parts.find((p) => p.name === open.name);
  // how much is said of each from near goes by what is loud there
  const loud = open?.items.map((i) => i.life).join() ?? "";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `loud` and `far` say what of `open` counts
  const close = useMemo(() => (open && far ? nearOf(open, far, w, h, mirror) : null), [far, loud, w, h, mirror, letters]);
  const cam = close?.cam ?? WHOLE;

  const marks = useMemo(() => (close ? close.stars : parts.flatMap((p) => p.stars)), [close, parts]);
  const kindAt = (x: number, y: number) => (close ? null : (parts.find(({ cell: c }) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)?.name ?? null));
  const { at, over, field } = useHand(board, marks, REACH_PX, kindAt, onNear);
  const wheel = useNearer((by) => {
    if (by > 0) return onNear(null);
    if (at !== null && close) return board.open(at, document.querySelector(`[data-project="${CSS.escape(at)}"]`));
    if (!close && over !== null) onNear(over);
  });
  const whose = useMemo(() => new Map(parts.flatMap((p) => p.stars.map((s) => [s.id, p] as const))), [parts]);

  // the names give each other room: the one that is pointed at finds its place among those that stand
  const said = useMemo(() => wordsIn(parts, w, h, mirror, wide ?? COUNTED), [parts, w, h, mirror, wide]);
  const pointed = useMemo(() => {
    const part = at === null || close ? undefined : whose.get(at);
    const star = part?.stars.find((s) => s.id === at);
    const item = at === null ? undefined : items.get(at);
    // beside its star where that is free, and beside it all the same where it is not: it stands on a ground of its own
    return part && star && item && !star.words ? (said.beside(part, star, item, { rows: false, leads: false }) ?? said.anyway(part, star, item)) : null;
  }, [at, close, whose, items, said]);

  // ---------- the light ----------
  useLayoutEffect(() => sky.current?.scene(scene, first), [sky, scene, first]);
  useLayoutEffect(() => sky.current?.find(lit), [sky, lit, scene]);
  useLayoutEffect(() => sky.current?.spending(shown), [sky, shown]);
  const seen = close ? null : (over ?? (at === null ? null : (whose.get(at)?.name ?? null)));
  useLayoutEffect(() => sky.current?.hand(at, seen), [sky, at, seen, scene]);
  const leaders = useMemo(() => (close ? leadersOf(close, items) : NONE), [close, items]);
  useLayoutEffect(() => {
    const painter = sky.current;
    if (!painter || !parts.length) return;
    const part = opened === null ? undefined : whose.get(opened);
    const star = part?.stars.find((s) => s.id === opened);
    if (!part || !star) return painter.view({ cam, near: close?.name ?? null, ring: close?.ring ?? 0, leaders, talk: null });
    // the talk about one: its star goes to the place of its road that is now
    const group = life.current.groups.find((g) => g.name === part.name);
    const from = close && close.name === part.name ? close : group ? nearOf(group, part, w, h, mirror) : null;
    if (from) painter.view({ cam: talkCam(from.cam, star, nowOn(w, h, board.line)), near: part.name, ring: from.ring, leaders: NONE, talk: star.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the board's line says when the road is laid out
  }, [sky, parts, cam, close, leaders, opened, board.line, w, h, mirror]);

  // ---------- what she says of it ----------
  const told = useMemo(() => {
    const item = at === null ? undefined : items.get(at);
    if (item && shown) return { name: item.name, note: standWord(item), yours: item.life === "waits" };
    if (item) {
      const news = [waitWord(item), newWord(item)].filter(Boolean).join(" · ");
      return { name: item.name, mark: item.mark, note: news || lifeWord(item, now), yours: item.life === "waits", hers: standWord(item) };
    }
    const group = groups.find((g) => g.name === (close ? close.name : over));
    if (!group) return null;
    if (shown) return { name: groupWord(group.name), count: t("portfolio.find.found", { n: group.items.length }), note: billedWord(moneySum(group.items, spent).billed) };
    const waiting = group.items.filter((i) => i.life === "waits").length;
    return { name: groupWord(group.name), count: t("portfolio.find.found", { n: group.items.length }), note: waiting ? t("portfolio.sum.waiting", { n: waiting }) : t("portfolio.sum.calm"), yours: waiting > 0 };
  }, [at, over, close, items, groups, now, shown, spent]);
  useEffect(() => useTold.setState({ told }), [told]);
  useEffect(() => () => useTold.setState({ told: null }), []);

  const her = useHer((s) => s.her);
  const look = (e: PointerEvent) => {
    field.onPointerMove(e);
    sky.current?.leans(0.5 - e.clientX / w, 0.5 - e.clientY / h);
    her?.look(over !== null || at !== null ? [e.clientX, e.clientY] : "you");
  };
  // who came near with the keyboard goes on with it there: on the first star of the constellation that waits, or its first
  const byKeys = useRef(false);
  const nearer = useCallback(
    (name: string, from: HTMLElement) => {
      byKeys.current = from.matches(":focus-visible");
      onNear(name);
    },
    [onNear],
  );
  const nearName = close?.name;
  useEffect(() => {
    if (nearName === undefined || !byKeys.current) return;
    byKeys.current = false;
    const stars = [...(field.ref.current?.querySelectorAll<HTMLElement>("[data-near] > [data-project]") ?? [])];
    (stars.find((el) => el.dataset.life === "waits") ?? stars[0])?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the field is one element
  }, [nearName]);
  return (
    <div
      {...field}
      className="lm-sky"
      // all of it stands by the window's own left; the words in it are read their own way
      dir="ltr"
      data-near={close ? "" : undefined}
      data-means={at !== null || (over !== null && !close) ? "" : undefined}
      onWheel={wheel}
      onPointerMove={look}
      onPointerDown={(e) => {
        field.onPointerDown(e);
        // the star answers the press itself, before the page knows what it means
        if (at !== null && e.button === 0) sky.current?.press(at);
      }}
      onPointerLeave={() => {
        field.onPointerLeave();
        sky.current?.leans(0, 0);
        her?.look("you");
      }}
    >
      <span ref={probe} className="lm-sky__probe" aria-hidden="true">
        <b className="lm-sky__kind" />
        <b className="lm-sky__named" />
        <small className="lm-sky__mark" />
      </span>
      {groups.map((group) => {
        const part = parts.find((p) => p.name === group.name);
        if (!part) return null;
        const is = close && close.name === part.name ? close : null;
        return (
          <Constellation
            key={group.name}
            group={group}
            part={part}
            near={is}
            cam={cam}
            gone={!!close && !is}
            back={!close && (over !== null ? over !== group.name : !!lit && !group.items.some((i) => lit.has(i.id)))}
            at={at !== null && whose.get(at) === part ? at : null}
            pointed={at !== null && whose.get(at) === part ? pointed : null}
            lit={lit}
            mirror={mirror}
            now={now}
            sent={sent}
            onNear={nearer}
          />
        );
      })}
      {close ? <Ways board={board} places={places} near={close.name} onNear={onNear} /> : null}
    </div>
  );
}

const NONE: readonly Leader[] = [];
/** From near, a thin line leads from what is said of a star to the road round it. */
function leadersOf(part: NearPart, items: ReadonlyMap<string, Item>): Leader[] {
  return part.stars.flatMap(({ id, x, y, words: s }): Leader[] => {
    if (!s) return [];
    const [ex, ey] = [s.side === "left" ? s.x + s.w + 8 : s.x - 8, s.y + Math.min(s.h, 28) / 2];
    const knee = ex + (x - ex) * 0.32;
    const far = Math.hypot(x - knee, y - ey) || 1;
    const short = Math.min(far, part.ring + 5) / far;
    return [{ id, waits: items.get(id)?.life === "waits", d: [ex, ey, knee, ey, x + (knee - x) * short, y + (ey - y) * short] }];
  });
}

/** Where the road of the project that is open has the place that is now, in the window: the talk has laid it out. Before
 *  it has, the beginning of its line. */
function nowOn(w: number, h: number, line: number): readonly [number, number] {
  const way = document.querySelector(".lm-portfolio-talk__way");
  const bead = way?.querySelector<HTMLElement>('li[data-state="now"] > i, li[data-state="now"] > button > i') ?? way?.querySelector<HTMLElement>("li:last-child > i");
  const box = (bead ?? way)?.getBoundingClientRect();
  if (!box || (!box.width && !box.height)) return [w * 0.2, line || h * 0.38];
  return bead ? [box.left + box.width / 2, box.top + box.height / 2] : [box.left + w * 0.06, box.top];
}

interface ConstellationProps {
  group: Group;
  /** Where it stands in the whole sky, and from near when it is the one that is near. */
  part: Part;
  near: NearPart | null;
  /** How the sky is seen, for one that is left behind (`gone`) when another one is near. */
  cam: Cam;
  gone: boolean;
  back: boolean;
  /** The project of it that is pointed at, and where its name stands if it has none of its own. */
  at: string | null;
  pointed: Words | null;
  lit: ReadonlySet<string> | null;
  mirror: boolean;
  now: number;
  /** The reports people sent, by their project, while those stand by the stars. */
  sent: ReadonlyMap<string, Letter>;
  onNear: (name: string, from: HTMLElement) => void;
}

const Constellation = memo(function Constellation({ group, part, near, cam, gone, back, at, pointed, lit, mirror, now, sent, onNear }: ConstellationProps) {
  const name = groupWord(group.name);
  const stars = new Map((near ?? part).stars.map((s) => [s.id, s]));
  // one that is left behind goes with the sky as a whole, and nothing in it is asked anything: one mark is moved, not
  // one for each of its stars. It can be neither pressed nor reached, nor is it read out.
  const left = gone ? { style: { transform: `matrix(${cam.map((v) => +v.toFixed(4)).join()})` }, inert: "" } : {};
  return (
    <section className="lm-sky__group" data-near={near ? "" : undefined} data-gone={gone ? "" : undefined} data-back={back ? "" : undefined} aria-label={name} {...left}>
      {near ? null : <span className="lm-sky__part" data-group={group.name || undefined} style={{ transform: `translate(${part.cell.x}px, ${part.cell.y}px)`, inlineSize: part.cell.w, blockSize: part.cell.h }} />}
      <button type="button" className="lm-sky__name" data-group={group.name} disabled={!!near} aria-expanded={!!near} aria-label={t("portfolio.sky.near", { name, n: group.items.length })} style={{ transform: `translate(${part.title.x}px, ${part.title.y}px) translate(-50%, -50%)` }} onClick={(e) => onNear(group.name, e.currentTarget)}>
        <b className="lm-sky__kind" dir="auto">
          {name}
        </b>
      </button>
      {group.items.map((item) => {
        const star = stars.get(item.id);
        if (!star) return null;
        const letter = gone ? undefined : sent.get(item.id);
        const says = near && star.words ? near[item.life === "waits" || item.life === "moves" ? "loud" : "quiet"] : undefined;
        const words = near ? star.words : (star.words ?? (at === item.id ? pointed : null));
        return (
          <Fragment key={item.id}>
            <Project item={item} x={star.x} y={star.y} words={words} named={!near && !!star.words} says={says} at={at === item.id} dim={!!lit && !lit.has(item.id)} mirror={mirror} now={now} />
            {letter ? <BySky letter={letter} now={now} x={star.x} y={star.y} /> : null}
          </Fragment>
        );
      })}
    </section>
  );
});

/** A small sheet by the star of a project somebody else shares: the report they sent. */
function BySky({ letter: { share, from, newest, fresh }, now, x, y }: { letter: Letter; now: number; x: number; y: number }) {
  const say = t("sent.star", { name: from, when: cameWord(newest.received, now), title: newest.title });
  return (
    <span className="lm-sky__by" style={{ transform: `translate(${x}px, ${y}px)` }}>
      <button type="button" className="lm-sky__sent" data-fresh={fresh ? "" : undefined} aria-label={say} title={say} onClick={() => openSent(share, newest.version)}>
        <svg viewBox="0 0 15 18" aria-hidden="true">
          <path d="M1.5 1.5h8l4 4v11h-12zM9.5 1.5v4h4M4.5 9.5h6M4.5 12.5h4" />
        </svg>
      </button>
    </span>
  );
}

interface ProjectProps {
  item: Item;
  /** Where its star stands: in the whole sky, or in the window when its constellation is near. Its words stand in the same. */
  x: number;
  y: number;
  words: Words | null;
  /** It says its name by itself. */
  named: boolean;
  says?: Says;
  at: boolean;
  dim: boolean;
  mirror: boolean;
  now: number;
}

const Project = memo(function Project({ item, x, y, words, named, says, at, dim, mirror, now }: ProjectProps) {
  const news = [waitWord(item), newWord(item)].filter(Boolean).join(" · ");
  const how = news || lifeWord(item, now);
  const place: CSSProperties | undefined = words
    ? says
      ? { ...(words.side === "left" ? { insetInlineEnd: x - words.x - words.w } : { insetInlineStart: words.x - x }), insetBlockStart: words.y - y, minBlockSize: words.h, inlineSize: words.w }
      : { insetInlineStart: words.x - x, insetBlockStart: words.y - y, inlineSize: words.w, blockSize: words.h }
    : undefined;
  return (
    <button
      type="button"
      className="lm-sky__project"
      data-project={item.id}
      data-life={item.life}
      data-at={at ? "" : undefined}
      data-dim={dim ? "" : undefined}
      data-named={named ? "" : undefined}
      data-says={says}
      tabIndex={at || item.life === "waits" || says ? 0 : -1}
      aria-label={heardOf(item, how)}
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      {item.going || item.life === "waits" ? <i className="lm-sky__lives" data-is={item.life === "waits" ? "waits" : "going"} /> : null}
      {words ? (
        <span key={says ?? "far"} className="lm-sky__words" data-side={words.side} data-rows={words.rows} style={place}>
          <span dir={mirror ? "rtl" : "ltr"}>
            <span className="lm-sky__head">
              <Name item={item} flies />
              {says === "name" && item.waits ? <em>{waitWord(item)}</em> : null}
            </span>
            {says && says !== "name" ? (
              <span className="lm-sky__stand">
                {item.waits ? <em>{waitWord(item)}</em> : null}
                <span dir={item.stand ? "auto" : undefined}>{standWord(item)}</span>
              </span>
            ) : null}
          </span>
        </span>
      ) : null}
    </button>
  );
});

function Ways({ board: { groups, mirror }, places, near, onNear }: { board: Board; places: readonly Place[]; near: string; onNear: (name: string | null) => void }) {
  const there = places.filter((p) => groups.some((g) => g.name === p.name));
  const next = there[(there.findIndex((p) => p.name === near) + 1) % there.length];
  return (
    <nav className="lm-sky__ways" dir={mirror ? "rtl" : "ltr"}>
      <button type="button" title={t("portfolio.sky.back")} onClick={() => onNear(null)}>
        <span aria-hidden="true">{mirror ? "›" : "‹"}</span> {t("portfolio.sky")}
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
