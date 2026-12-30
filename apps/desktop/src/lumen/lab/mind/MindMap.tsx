// The design as a map that grows outwards as one presses: the middle, its areas on two sides, and on each branch what rests
// on it. Pressing a name reads it where it stands, a number unfolds, a drag moves a branch with all that hangs on it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { LAB_LOOSE, type Lab, type LabAsk, type LabOfferPart, type LabOption } from "../../../lib/contract";
import { Canvas, type CanvasApi, type Grab } from "../../canvas/Canvas";
import { OVER, boxToScreen, bring, fit, panBy } from "../../canvas/camera";
import type { Box, Camera, Insets, Spot, View } from "../../canvas/types";
import { BESIDE } from "../../consult/place";
import type { Ground } from "../../consult/store";
import { isolated, t } from "../../locale/t";
import { andList } from "../../locale/format";
import type { Offs, Sides } from "../ground";
import { asksOf, nameOf as nameIn } from "../model";
import { measureIn } from "../text";
import type { Again, Was } from "../views/again";
import { useLab } from "../store";
import { takeOutWords } from "../words";
import { useAttention } from "../views/attention";
import { dropHalf, halfOf, keepHalf, placeOf } from "../views/half";
import { areaWords, thoughtOf } from "../views/hand";
import { besides, turnsOf } from "../views/before";
import type { ListOf } from "../views/names";
import type { Would } from "../views/would";
import { arrange, badgeOf, besideThem, boundsOf, type Laid, type Placed } from "./arrange";
import { barred, below, clearOf, inWindow, isLow, seenFrom, wholeOf } from "./clear";
import { Bars, Finder, Said, Small, TAKEN, smallAt, type Steps } from "./Bars";
import { atDepth, canFold, hidden, openTo, press, sameFolds, shown, withOpen, worn, type Depth, type Folds } from "./folds";
import { standsFor, withHers } from "./hers";
import { useLeading } from "./leading";
import { useWished } from "./obey";
import { leadMap, type Lead, type Near, type Whose } from "./lead";
import { useNews } from "./news";
import { NOTE, Note, Options, Pen, Picker, RestsOn, type Act, type Stopped, type Then, type Tied } from "./Note";
import { signsOf } from "../facts";
import { toQuestion } from "../HerTurn";
import { didSay, shakenBy, wouldSay, type Words } from "./says";
import { Lit } from "./Lit";
import { FAR, drawnAt, sizesFrom } from "./far";
import { findIn } from "./find";
import { placesOf } from "./places";
import { sizesOf } from "./size";
import { pushed, standAt, viewAgain, type Stand } from "./trail";
import { MAKES_ROOM, useDrawn, type Intent } from "./stage";
import { HEART, askTwig, sidesIn, sorted, treeOf, wayIn, type Tree, type TwigKind } from "./tree";
import { Twig, type Hand } from "./Twig";
import { DONE, HEAD, endWalk, nextOf, stopsOf, useWalking, whyOf, type Stop } from "./walk";
import "./mind.css";

/** Nothing the map brings about by itself is drawn smaller than this; at it the smallest letters are 13 px. */
export const READABLE = 0.8;
/** What an answer brought is shown no smaller than this: at it the smallest names have letters of 12 px. What does not fit is
 *  gone through place by place. */
export const FLOOR = 0.73;
/** Px of the map's height a line over it leaves at least where the map is placed. */
const LEFT = 220;
/** How much nearer one may be brought so that no name lies half under a bar. */
const NEARER = [1, 1.05, 1.1, 1.15];
/** How near one stands to read something, and how near one is brought to it. */
const READS = { stays: 0.9, goes: 1 };
/** Px on the screen kept free round what was unfolded, and round what is read. */
const PAD = 14;
/** Px a note keeps at least, however low the window. */
const LEAST = 150;
/** Px "5 more" hangs under the line it stands at. */
const HANGS = 16;
/** How many decisions a name counts for where not all find a place free of the bars. */
const WEIGHS: Partial<Record<TwigKind, number>> = { heart: 8, area: 3 };
/** Px an arrow with Shift moves a branch. */
const NUDGE = 16;
/** Px round the small map in which its ground fades. */
const SOFT = 12;
/** How many names the one that is read counts for, where not all of them find a place free of the bars. */
const READ_FIRST = 20;
const NONE_OFFERED: readonly string[] = [];
/** Px the opening view leaves the middle for at first, so that no words stand under a bar. */
const ASIDE = 90;
/** Part of the window one step to a side takes. */
const MOVES = 0.4;
/** Ms the last word of a walk stays. */
const SAYS = 7000;

export interface MapApi extends CanvasApi {
  /** Opens the way to it, reads it and goes there. */
  goTo: (id: string) => void;
}
export interface MindMapProps {
  lab: Lab;
  insets: Insets;
  flip: boolean;
  /** How much larger than usual the person has the letters. */
  letters: number;
  /** The font family words are measured in, and what changes with the letters under the page. */
  face: string;
  turn: string;
  calm: boolean;
  offs: Offs;
  sides: Sides;
  folds: Folds;
  steps: Steps;
  onFolds: (folds: Folds) => void;
  onSides: (sides: Sides) => void;
  onMove: (offs: Offs) => void;
  /** A new decision in that area, or as a part of that one; its id, or null when it was refused. `name`: what it is called
   *  already, and the words say only what it is. */
  onAdd: (area: string | null, words: string, on: string | null, name?: string) => Promise<string | null>;
  /** The place that stands in the middle; null for the whole design. */
  middle?: string | null;
  /** What that one is a part of; null: the whole design. */
  above?: string | null;
  /** Another place is to stand in the middle, null: the whole design. */
  onInto_?: (id: string | null) => void;
  /** These are to be seen. Whether that takes another middle, which is then on its way. */
  onSeek?: (ids: readonly string[], as: Seek["as"]) => boolean;
  /** The empty place is not needed there. */
  onWithout?: (id: string) => void;
  /** What was to be seen when this middle came. */
  seek?: Seek | null;
  /** What is tied to a place of this map and stands on none of it. */
  away?: (id: string) => readonly Tied[];
  /** What was written on empty ground stands where it was written. */
  onStand: (offs: Offs) => void;
  /** She offers a place for each of these. */
  onPlaces: (ids: readonly string[]) => void;
  onReword: (id: string, words: string) => Promise<boolean>;
  /** Whether it was taken. */
  onInto: (id: string, area: string) => Promise<boolean>;
  onTie: (id: string, on: string) => Promise<boolean>;
  onOut: (id: string) => void;
  /** What an answer pointed at would do stays shown: one is on the way to what it names, or went there. */
  onHold: (held: boolean | "there") => void;
  onKeep: (id: string, keep: boolean) => void;
  onAbout: (id: string) => void;
  /** Her question on show, the answer on its way, and whether anything is. */
  ask: LabAsk | null;
  picked: string | null;
  /** The answer whose doing is shown. */
  meant: string | null;
  busy: boolean;
  onOver: (option: string | null, focused?: boolean) => void;
  onPick: (e: MouseEvent, option: LabOption) => void;
  /** The person says it in their own words, or puts the question away for now. */
  onOwn: () => void;
  onLater: () => void;
  /** What the answer pointed at would do, or else all she would change, part by part. */
  would: Would | null;
  parts: readonly LabOfferPart[];
  onPart: (part: string, take: boolean) => void;
  again: Again;
  was?: Was;
  clash: ReadonlyMap<string, readonly string[]>;
  onHolds: (ids: readonly string[]) => void;
  onIdea: (id: string, take: boolean) => void;
  onList: (which: ListOf) => void;
  /** The drafts are counted under the map, and pointed at there. */
  drafts: boolean;
  /** A page lies over the map. */
  under: boolean;
  /** Her panel stands beside it. */
  docked: boolean;
  /** A picture of the whole design in place of the one of what stands here. */
  small?: (at: CSSProperties) => ReactNode;
  /** What is read now. */
  onRead?: (id: string | null) => void;
  api?: (api: MapApi | null) => void;
}

/** tie: what it rests on is chosen. drop: `of` was let go on it, and whether that rests on it is asked. */
type Open = { id: string; as: "read" | "words" | "new" | "tie" | "into" } | { id: string; as: "drop"; of: string };
/** A pen over the map: at this place of the window, null where the words under the map are; and where on the map what is
 *  written there is to stand. */
interface Jot {
  x: number | null;
  y: number;
  at: Spot | null;
  focus: Element | null;
}
/** Where a thought goes: into which area, null for a new one, and what it rests on. */
interface Slot {
  area: string | null;
  on: string | null;
  name?: string;
}
/** `as`: read it, only see it, or see what hangs on it as well. */
export interface Seek {
  ids: readonly string[];
  as: "read" | Near;
}
/** So many in a place that it is seen better when it stands in the middle. */
const DEEP = 5;
/** Places from which on what is folded away is not drawn at all. */
const LARGE = 200;
/** Px from one thought written on empty ground to the next, and how high its pen is. */
const JOTS = 34;
const JOT = 190;
/** What a journey over the map is called while it goes on. */
const [WALK, LEAD, ANSWER] = ["walk", "lead:", "answer:"];
const nameIs = (root: HTMLElement | null, id: string) => [...(root?.querySelectorAll<HTMLElement>("[data-twig]") ?? [])].find((e) => e.dataset.twig === id)?.querySelector<HTMLElement>("[role=treeitem]");
const sameOpen = (a: Open | null, b: Open | null) => a?.id === b?.id && a?.as === b?.as;
/** Ms after an answer in which the map keeps to what it brought while things still move. */
const AIMS = 900;
/** How many names that fit are offered at once. */
const OFFERED = 6;
const inside = (c: Camera, v: View, box: Box, pad = PAD, edges: Insets = v.insets): boolean => {
  const s = boxToScreen(c, v, box);
  return s.x >= edges.left + pad && s.y >= edges.top + pad && s.x + s.w <= v.size.w - edges.right - pad && s.y + s.h <= v.size.h - edges.bottom - pad;
};
/** Under the name of a branch stands what it says; on its card all of it, where that was cut. */
const restOf = (twig: { id: string; text: string }, lab: Lab): string => {
  const all = lab.areas.find((a) => a.id === twig.id)?.about ?? "";
  return all === twig.text ? "" : all;
};
/** The rows over the map as they stand: what is said there goes and comes. */
const barsOf = (el: HTMLElement): Box[] => {
  const r = el.getBoundingClientRect();
  return [...el.querySelectorAll(".lm-mind-bar:not([data-idle]), .lm-above-mini")].flatMap((e) => {
    const b = e.getBoundingClientRect();
    return b.width ? [{ x: b.x - r.x, y: b.y - r.y, w: b.width, h: b.height }] : [];
  });
};
/** Of what stands there the name alone: that one is always seen whole. */
const nameBox = (p: Placed): Box => ({ x: p.x, y: p.y, w: p.w, h: p.th });
const middleOf = (b: Box, z: number): Camera => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, z });
const under = (tree: Tree, id: string): string[] => [id, ...tree.twigs.get(id)!.kids.flatMap((k) => under(tree, k))];

/** The canvas draws what stands on it once it knows its own size, which can be after the places were reckoned. */
function Mounted({ onMount }: { onMount: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the names are there
  useLayoutEffect(onMount, []);
  return null;
}

export function MindMap(props: MindMapProps) {
  const { lab, insets, flip, letters, face, turn, calm, offs, sides, steps, onFolds, onSides, onMove, onAdd, onStand, onPlaces, onReword, onInto, onTie, onOut, onHold, onKeep, onAbout, onRead, api } = props;
  const { ask, picked, meant, busy, onOver, onPick, onOwn, onLater, would, parts, onPart, again, was, clash, onHolds, onIdea, onList, drafts, under: covered, docked } = props;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasApi | null>(null);
  const [ready, setReady] = useState(false);
  // the sentence stood alone there before
  const [grew] = useState(() => useAttention.getState().begun === lab.space_id);
  useEffect(() => useAttention.setState({ begun: null }), []);

  const free = useMemo(() => ({ ...insets, top: insets.top + TAKEN.top, bottom: insets.bottom + TAKEN.bottom }), [insets]);

  // ---------- what there is, and where ----------
  /** Her question stands once: while it is in her panel, the map says only where it belongs. */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its words are said anew in another language
  const beside = useMemo(() => (ask && docked ? { ...ask, ask: t("lab.mind.asks.here") } : ask), [ask, docked, turn]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its words are said anew in another language
  const own = useMemo(() => sorted(treeOf(lab, beside, sides), (n) => t("lab.sort.count", { n }), t("lab.sort.places")), [lab, beside, sides, turn]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its words are said anew in another language
  const sums = useMemo(() => signsOf(lab), [lab, turn]);
  const hers = useMemo(() => withHers(own, { would, parts, again, clash, sums }, (how, area) => (how === "moves" ? t("lab.mind.is.moves", { area: isolated(area ?? "") }) : t(`lab.mind.is.${how}`))), [own, would, parts, again, clash, sums]);
  const { tree } = hers;
  // what an answer is about is seen, wherever it was folded away; that is not kept, unless the answer is given
  /** What she unfolded while she led: seen, and kept only once the person does something there. */
  const [led, setLed] = useState<ReadonlySet<string>>(new Set());
  const open_ = useMemo(() => withOpen(tree, props.folds, led), [tree, props.folds, led]);
  const forIt = useMemo(() => openTo(tree, open_, hers.touched), [tree, open_, hers.touched]);
  const folds = forIt.folds;
  useEffect(() => {
    if (own.areas.some((id) => sides.get(id) !== own.twigs.get(id)!.side)) onSides(sidesIn(own));
  }, [own, sides, onSides]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the letters under the page change
  const words = useMemo(() => sizesOf(tree, measureIn(face), { draft: t("lab.is.draft"), idea: t("lab.is.idea"), open: t("lab.is.open"), empty: t("lab.is.empty"), apart: (tool) => t("lab.is.apart", { tool }), more: (n) => t("lab.mind.more", { n }), carries: (n) => t("lab.mind.carries", { n }) }, letters, !flip), [tree, face, turn, letters, flip]);
  const [opened, setOpen] = useState<Open | null>(null);
  const open = opened && tree.twigs.has(opened.id) ? opened : null;
  // a question that was answered is closed for good: taken back, it stands there again and does not open by itself
  const answered = !!opened?.id.startsWith("ask:") && !open;
  useEffect(() => {
    if (answered) setOpen(null);
  }, [answered]);
  /** How large what hangs under the open one is, once it was drawn. */
  const [note, setNote] = useState<{ key: string; h: number } | null>(null);
  const key = open && `${open.id}:${open.as}`;
  const high = note && note.key === key ? note.h : null;
  const read = open?.id ?? null;
  const sizes = useMemo(() => {
    const s = read && words.get(read);
    return s && high !== null ? new Map(words).set(read, { ...s, w: Math.max(NOTE, s.w), h: Math.max(s.h, s.th + 4 + high) }) : words;
  }, [words, read, high]);
  const laid = useMemo(() => arrange(tree, folds, sizes, offs), [tree, folds, sizes, offs]);
  const waits = !!open && high === null;
  /** Px between the bars, and what of it is left under the open name: more its note never takes, so its buttons stay in sight. */
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const el = root.current!;
    const say = () => setTall(el.clientHeight);
    say();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(say);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const room = tall - free.top - free.bottom - 2 * PAD;
  const most = tall && read ? Math.max(LEAST, Math.floor(room / READS.goes - (words.get(read)?.th ?? 0) - 4)) : null;
  /** Nobody has done anything yet: letters that come late may still change where one begins. */
  const untouched = useRef(true);
  const map = useDrawn({ root, canvas, tree, folds, sizes, laid, open: read, flip, still: calm, waits, holds: untouched.current ? [] : [read, ask && askTwig(ask), HEART], grows: grew });
  const offered = parts.length ? hers.touched : NONE_OFFERED;
  const now = useRef({ tree, folds, laid, open, offs, kept: props.folds, led, offered });
  now.current = { tree, folds, laid, open, offs, kept: props.folds, led, offered };
  /** What is kept, with what she unfolded on the way to this one: the person does something there, so it is theirs now. */
  const mine = useCallback((id: string): Folds => {
    const { tree, kept, led } = now.current;
    return withOpen(tree, kept, wayIn(tree, id).filter((k) => led.has(k)));
  }, []);
  const keepFolds = useCallback((to: Folds, id?: string, shut = false) => {
    const { tree, kept, led } = now.current;
    const left = id ? new Set([...led].filter((k) => !wayIn(tree, id).includes(k) && !(shut && wayIn(tree, k).includes(id)))) : new Set<string>();
    if (left.size !== led.size) setLed(left);
    if (!sameFolds(to, kept)) onFolds(to);
    // whether the map is laid out anew for it
    return left.size !== led.size || !sameFolds(to, kept);
  }, [onFolds]);
  const [trail, setTrail] = useState<readonly Stand<Open>[]>([]);
  const trailed = useRef(trail);
  trailed.current = trail;
  /** What the person folded or unfolded themselves since stays so when they go back. */
  const ownFolds = useCallback(() => setTrail((had) => (had.every((s) => s.own) ? had : had.map((s) => ({ ...s, own: true })))), []);
  const theirs = useCallback((id: string) => {
    const { led, tree } = now.current;
    if (!led.size || !tree.twigs.has(id) || !wayIn(tree, id).some((k) => led.has(k))) return;
    ownFolds();
    keepFolds(mine(id), id);
  }, [keepFolds, mine, ownFolds]);
  useEffect(() => onRead?.(read), [read, onRead]);

  // ---------- where one stands ----------
  /** What there is to read, with "5 more" beside it. */
  const wordsOf = useCallback((at: Laid): { id: string; box: Placed }[] => {
    const { tree, folds } = now.current;
    return [...at.at].map(([id, p]) => {
      const twig = tree.twigs.get(id)!;
      if (id === HEART || !canFold(tree, id)) return { id, box: p };
      const more = badgeOf(p, hidden(tree, folds, id) > 0);
      // the word there stands across the line, and reaches below what stands on it
      return { id, box: { ...p, x: twig.side < 0 ? p.x - more : p.x, w: p.w + more, h: Math.max(p.h, p.th + HANGS) } };
    });
  }, []);
  /** The same, the title and the areas as often as they weigh: rather two decisions half under a bar than one of these. */
  const weighed = useCallback((at: Laid): Placed[] => wordsOf(at).flatMap(({ id, box }) => Array.from({ length: WEIGHS[now.current.tree.twigs.get(id)!.kind] ?? 1 }, () => box)), [wordsOf]);
  /** All of it, as large as it finds room between the words of the bars. */
  const wholeAt = useCallback((at: Laid, most = 1): Camera => {
    const view = canvas.current!.view();
    const box = boundsOf(at.at.values());
    const least = fit(box, view, { most, pad: PAD, over: OVER });
    const el = root.current;
    if (!el) return least;
    const bars = barsOf(el);
    const words = wordsOf(at);
    const { tree } = now.current;
    // from afar the names of the areas and the middle are drawn larger, and the others not at all
    const wordsAt = (z: number) => {
      const by = sizesFrom(z, at, tree);
      return words.flatMap(({ id, box }) => {
        const n = by.get(id);
        return n === undefined ? (z < FAR ? [] : [box]) : n.by > 1 ? [drawnAt(id, at.at.get(id)!, n, at, tree)] : n.by ? [box] : [];
      });
    };
    // where the row over the map is high no size is free of it: then as few words as can be stand under it
    return wholeOf(box, view, wordsAt, bars, insets, least.z, most) ?? clearOf(least, view, wordsAt(least.z), bars, (c) => inWindow(c, view, box, insets), insets);
  }, [insets, wordsOf]);
  /** What stands over the map as seen from there, the small map too unless it gives way. */
  const overIt = useCallback((c: Camera, at: Laid): Box[] => {
    const el = root.current!;
    const view = canvas.current!.view();
    const small = el.querySelector(".lm-mind-small");
    // gone when all of it is in sight; on a low window it gives way itself
    if (!small || isLow(view) || inWindow(c, view, boundsOf(at.at.values()), insets)) return barsOf(el);
    const [r, b] = [el.getBoundingClientRect(), small.getBoundingClientRect()];
    return b.width ? [...barsOf(el), { x: b.x - r.x - SOFT, y: b.y - r.y - SOFT, w: b.width + 2 * SOFT, h: b.height + 2 * SOFT }] : barsOf(el);
  }, [insets]);
  /** The same place, a little aside where words would stand under a bar. */
  const clear = useCallback((c: Camera, at: Laid, holds: readonly Box[] = [], most?: number, first?: Placed, edges?: Insets): Camera => {
    const el = root.current;
    const view = canvas.current!.view();
    if (!el) return c;
    const bars = overIt(c, at);
    const words = weighed(at);
    // what is read comes before all the names round it
    if (first) words.push(...Array.from({ length: READ_FIRST }, () => first));
    return clearOf(c, view, words, bars, (to) => holds.every((box) => inside(to, view, box, 0, edges)), insets, most);
  }, [insets, overIt, weighed]);
  /** The first of these from which no name stands under what lies over the map, or the one with the fewest. */
  const freest = useCallback((all: readonly Camera[], at: Laid): Camera => {
    if (!root.current) return all[0]!;
    const [view, words] = [canvas.current!.view(), weighed(at)];
    const under = all.map((c) => barred(c, view, words, overIt(c, at)));
    return all[under.indexOf(Math.min(...under))]!;
  }, [overIt, weighed]);
  const begins = useCallback((at: Laid, depth: Depth): Camera => {
    const view = canvas.current!.view();
    const all = boundsOf(at.at.values());
    const c = wholeAt(at, 1.1);
    if (c.z < READABLE && depth !== 1) return freest(NEARER.map((n) => clear(middleOf(at.at.get(HEART)!, READABLE * n), at, [nameBox(at.at.get(HEART)!)])), at);
    if (c.z >= READABLE) return clear(c, at);
    // not all of it finds room: the middle stands in the middle, and her question is whole
    const heart = nameBox(at.at.get(HEART)!);
    const { size, insets: i } = view;
    const mid = middleOf(at.at.get(HEART)!, READABLE);
    const holds = { x: all.w * READABLE <= size.w - i.left - i.right - 2 * PAD, y: all.h * READABLE <= size.h - i.top - i.bottom - 2 * PAD };
    const to = { ...c, z: READABLE, x: holds.x ? c.x : mid.x, y: holds.y ? c.y : mid.y };
    // what she offers comes before what she asks: it waits for an answer, part by part
    const offered = now.current.offered.flatMap((id) => at.at.get(id) ?? []);
    const ask = [...at.at].find(([id]) => now.current.tree.twigs.get(id)?.kind === "ask")?.[1];
    const asks = offered.length ? boundsOf(offered) : ask && nameBox(ask);
    const seen = asks ? bring(to, view, asks, PAD) : to;
    const both = !!asks && inside(seen, view, heart, 0);
    const from = both ? seen : to;
    const whole = both ? [heart, asks] : [heart];
    const near = clear(from, at, whole, ASIDE);
    if (!root.current) return near;
    // where that little leaves a name under a bar it goes as far as it takes, if that frees them all
    const under = (c: Camera) => barred(c, view, weighed(at), overIt(c, at));
    const far = under(near) ? clear(from, at, whole) : near;
    return under(far) ? near : far;
  }, [clear, freest, overIt, weighed, wholeAt]);
  useLayoutEffect(() => {
    if (!ready || !untouched.current) return;
    canvas.current!.fly(begins(laid, folds.depth), { jump: true });
  }, [ready, laid, begins, folds.depth, free]);
  useLayoutEffect(() => {
    if (!ready) return;
    map.looked();
    return canvas.current!.watch(map.looked);
  }, [ready, map]);

  // ---------- reading, and writing where one reads ----------
  const typed = useRef("");
  const points = useRef(lab.points);
  points.current = lab.points;
  const own_ = useRef(lab.areas);
  own_.current = lab.areas;
  const wasIn = (o: Open): string => {
    if (o.as !== "words") return "";
    const [point, area] = [points.current.find((p) => p.id === o.id), own_.current.find((a) => a.id === o.id)];
    return point ? thoughtOf(point) : area ? areaWords(area) : "";
  };
  /** One can write there. */
  const writes = (o: Open | null): o is Open => o?.as === "words" || o?.as === "new";
  const placed = (o: Open) => placeOf(lab.space_id, o.id, o.as);
  const lets = useRef(() => undefined as void);
  /** A thought that belongs nowhere yet is written over the map: at this place of the window, and to stand there. */
  const [jot, setJot] = useState<Jot | null>(null);
  const jots = useRef(jot);
  jots.current = jot;
  const LOOSE = placeOf(lab.space_id, LAB_LOOSE, "new");
  lets.current = () => {
    if (jots.current) keepHalf(LOOSE, typed.current);
    else if (writes(now.current.open)) keepHalf(placed(now.current.open), typed.current, wasIn(now.current.open));
  };
  /** Where the next thought goes while the pen is not there yet: one writes faster than the daemon answers. */
  const aim = useRef<Promise<Slot> | null>(null);
  /** What was written since the pen was opened there. */
  const wrote = useRef<string[]>([]);
  const [nib, setNib] = useState(0);
  // another view, or another design: what stands half written waits
  useEffect(() => () => lets.current(), []);
  /** What is read is whole between the bars, its buttons too, before anything is brought out from under a bar. */
  const wholeIn = (c: Camera, view: View, p: Placed): Box => (inside(c, view, p, 0) ? p : nameBox(p));
  const goes = useCallback((id: string): Intent["fly"] => (at, c) => {
    const p = at.at.get(id);
    const view = canvas.current!.view();
    // it is in sight already: it only comes out from under a bar
    if (p && c.z >= READS.stays && inside(c, view, p)) return clear(c, { ...at, at: new Map([[id, p]]) }, [wholeIn(c, view, p)]);
    if (!p) return null;
    // no nearer than all of it has room; of what is higher even then its beginning
    const z = Math.max(READS.goes, Math.min(c.z, (view.size.h - view.insets.top - view.insets.bottom - 2 * PAD) / p.h));
    const to = bring(middleOf(p, z), view, p, PAD);
    return clear(to, at, [wholeIn(to, view, p)], undefined, p);
  }, [clear]);
  /** The same place, moved only as far as all of what is read takes. */
  const stays = useCallback((id: string): Intent["fly"] => (at, c) => {
    const p = at.at.get(id);
    const view = canvas.current!.view();
    if (!p || inside(c, view, p, 0)) return null;
    // what grew higher than the window at this size is seen from a little further away, so its buttons stay in sight
    const z = Math.max(READS.goes, Math.min(c.z, (view.size.h - view.insets.top - view.insets.bottom - 2 * PAD) / p.h));
    const to = bring(z < c.z ? middleOf(p, z) : c, view, p, PAD);
    return clear(to, at, [wholeIn(to, view, p)], undefined, p);
  }, [clear]);
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(".lm-mind-note");
    if (!el || !key || !read) return;
    let was = 0;
    const say = () => {
      const h = el.offsetHeight;
      // a list came under the buttons, or the window grew lower: they are in sight again; the way to another one goes on
      if (was && Math.abs(was - h) >= 1 && !map.bound()) map.next({ keep: read, to: read, fly: stays(read) });
      was = h;
      setNote((n) => (n?.key === key && Math.abs(n.h - h) < 1 ? n : { key, h }));
    };
    say();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(say);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [key, read, ready, map, stays]);
  const roomWas = useRef(room);
  useEffect(() => {
    const less = room < roomWas.current;
    roomWas.current = room;
    const [c, id] = [canvas.current, now.current.open?.id];
    const p = id && now.current.laid.at.get(id);
    // only what stood in sight until now: what the person moved out of it stays there
    if (!less || !c || !p || waits || !inside(c.camera(), c.view(), nameBox(p), 0)) return;
    const to = stays(id)!(now.current.laid, c.camera());
    if (to) c.fly(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when there is less room, and not when anything else changes
  }, [room]);
  /** Opens this one and no other; words nobody kept yet wait where they were written. `sure`: they were taken care of. */
  const turnTo = useCallback((to: Open | null, sure = false): boolean => {
    const from = now.current.open;
    if (!sure) lets.current();
    aim.current = null;
    wrote.current = [];
    setJot(null);
    untouched.current = false;
    // a search is over once one goes elsewhere: it dims nothing one is taken to
    if (to) setFinding(null);
    if (to) typed.current = (writes(to) && halfOf(placeOf(lab.space_id, to.id, to.as))) || wasIn(to);
    // what was read is closed in its place, and what one looks at stays where it is
    const c = canvas.current;
    const p = from && now.current.laid.at.get(from.id);
    const keep = from && (!c || !p || inside(c.camera(), c.view(), nameBox(p), 0) ? from.id : standAt(c.camera(), now.current.laid)?.id);
    map.next(to ? { keep: to.id, to: to.id, fly: goes(to.id) } : keep ? { keep } : {});
    setOpen(to);
    return true;
  }, [map, goes, lab.space_id]);
  const stand = useCallback((journey?: string): Stand<Open> | null => {
    const [c, { laid, open, kept, led }] = [canvas.current, now.current];
    if (!c) return null;
    const focus = document.activeElement?.closest<HTMLElement>("[data-twig]")?.dataset.twig ?? null;
    return { camera: c.camera(), by: standAt(c.camera(), laid), open: open && writes(open) ? { id: open.id, as: "read" } : open, focus, kept, led, journey };
  }, []);
  const push = useCallback((to: Stand<Open> | null) => void (to && setTrail((had) => pushed(had, to, sameOpen))), []);
  /** The person is taken elsewhere: Back leads to where they are now. */
  const leaves = useCallback((journey?: string) => {
    push(stand(journey));
    if (canvas.current && !useAttention.getState().from) useAttention.setState({ from: canvas.current.camera() });
  }, [push, stand]);
  /** What is lit: what she speaks of, or what one was taken to. */
  const [spoken, setSpoken] = useState<ReadonlySet<string>>(new Set());
  /** The keyboard goes there as soon as it stands there. */
  const wants = useRef<string | null>(null);
  const seeks = useRef(props.onSeek);
  seeks.current = props.onSeek;
  /** `stays`: the way to it is unfolded here, however long it is; no other place comes into the middle. */
  const goTo = useCallback((id: string, as: "read" | "words" = "read", stays = false) => {
    const { tree } = now.current;
    if (!stays && seeks.current?.([id], "read")) return;
    if (!tree.twigs.has(id) || !turnTo({ id, as })) return;
    map.next({ to: id, fly: goes(id) });
    wants.current = id;
    keepFolds(openTo(tree, mine(id), [id]).folds, id);
  }, [turnTo, map, goes, keepFolds, mine]);
  const unfold = useCallback((id: string) => {
    const { tree, folds } = now.current;
    if (!canFold(tree, id)) return;
    untouched.current = false;
    ownFolds();
    const here = stand();
    const comes = hidden(tree, folds, id) > 0;
    const to = press(tree, comes ? mine(id) : withOpen(tree, mine(id), [id]), id);
    map.next({
      keep: id,
      // one goes along only when what came does not stand in the window at a size that can be read
      fly: (at, c) => {
        const view = canvas.current!.view();
        const box = boundsOf(under(tree, id).flatMap((k) => at.at.get(k) ?? []));
        if (!comes || (c.z >= READABLE && inside(c, view, box, 0))) return null;
        const f = fit(box, view, { most: Math.min(1, Math.max(c.z, READABLE)), pad: PAD });
        if (here) push({ ...here, own: true });
        return clear(f.z >= READABLE ? f : bring({ ...f, z: READABLE }, view, at.at.get(id)!, PAD), at, [nameBox(at.at.get(id)!)]);
      },
    });
    keepFolds(to, id, !comes);
  }, [map, keepFolds, mine, clear, ownFolds, push, stand]);
  const deep = (d: Depth) => {
    if (!turnTo(null)) return;
    ownFolds();
    map.next({ fly: (at) => begins(at, d) });
    keepFolds(atDepth(d));
  };
  const whole = useCallback(() => {
    untouched.current = false;
    canvas.current?.fly(wholeAt(now.current.laid));
  }, [wholeAt]);
  /** All of it, at the person's word. */
  const sees_all = () => {
    leaves();
    whole();
  };
  /** To one that is named somewhere. */
  const visit = (id: string) => {
    leaves();
    goTo(id);
  };
  const visit_ = useRef(visit);
  visit_.current = visit;
  const shown_ = useRef<(ids: readonly string[]) => void>(() => undefined);
  const [came, setCame] = useState<{ id: string; read: boolean; pen?: "stays" | "goes"; at?: Spot | null } | null>(null);
  useEffect(() => {
    if (!came || !tree.twigs.has(came.id)) return;
    setCame(null);
    if (came.pen === "goes") {
      // what is written already goes along
      const had = typed.current;
      turnTo({ id: came.id, as: "new" }, true);
      typed.current = had || typed.current;
      setNib((n) => n + 1);
      return void keepFolds(openTo(tree, mine(came.id), [came.id]).folds, came.id);
    }
    if (came.pen) {
      setSpoken(new Set(wrote.current.filter((id) => tree.twigs.has(id))));
      const seen = openTo(tree, mine(came.id), [came.id]).folds;
      if (jots.current) {
        if (came.at) onStand(new Map([[came.id, came.at]]));
        return void keepFolds(seen, came.id);
      }
      const pen = now.current.open?.id;
      // no further than both are seen: what one writes in, and what came of it
      if (pen) map.next({ keep: pen, to: came.id, fly: (at, c) => {
        const [view, box, kid] = [canvas.current!.view(), at.at.get(pen), at.at.get(came.id)];
        const seen = kid ? bring(c, view, nameBox(kid), PAD) : c;
        const to = box ? bring(seen, view, wholeIn(seen, view, box), PAD) : seen;
        return to === c ? null : to;
      } });
      return void keepFolds(seen, came.id);
    }
    if (came.read) return goTo(came.id);
    // moved by hand, it is followed to where it stands now, and lit there
    leaves();
    setSpoken(new Set([came.id]));
    if (keepFolds(openTo(tree, mine(came.id), [came.id]).folds, came.id) || !now.current.laid.at.has(came.id)) {
      map.next({ to: came.id, fly: goes(came.id) });
      wants.current = came.id;
      return;
    }
    // it stands there already: nothing is laid out that a flight could wait for
    map.take();
    const to = goes(came.id)!(now.current.laid, canvas.current!.camera());
    if (to) canvas.current!.fly(to);
    setCursor(came.id);
    wants.current = came.id;
  }, [came, tree, goTo, goes, keepFolds, leaves, map, mine, turnTo, onStand]);
  /** The pen is put down: the keyboard is on what was written last, where that is in sight. */
  const ends = (goes_on = false) => {
    const [last, from, to] = [wrote.current[wrote.current.length - 1], open?.id, jot?.focus];
    turnTo(null);
    if (last && tree.twigs.has(last) && (!jot || sees(last))) return go(last);
    // what belongs nowhere yet may stand out of sight: one who has written it all is taken there, and Back is where they were
    if (last && tree.twigs.has(last) && goes_on) return setCame({ id: last, read: false });
    if (from) nameOf(from)?.focus({ preventScroll: true });
    else if (to instanceof HTMLElement && to.isConnected) to.focus({ preventScroll: true });
  };
  /** One thought after the other, each kept as it is written; what the daemon would not have comes back into the field. */
  const write = (then: Then): boolean => {
    const at = jot ? null : open!;
    const words = typed.current.trim();
    const twig = at && tree.twigs.get(at.id)!;
    const up = twig && twig.kind !== "heart" ? twig.up : null;
    const turns = (id: string) => (turnTo({ id, as: "new" }), true);
    if (!words) {
      if (then === "beside") return ends(true), true;
      const last = then === "out" ? up : wrote.current[wrote.current.length - 1];
      return !!last && tree.twigs.has(last) && turns(last);
    }
    if (at) theirs(at.id);
    const slot: Slot = !twig ? { area: LAB_LOOSE, on: null } : twig.empty ? { area: twig.area, on: twig.up === twig.area ? null : twig.up, name: twig.name } : { area: twig.area, on: isDecision(twig.id) && twig.id !== twig.area ? twig.id : null };
    const to = aim.current ?? Promise.resolve(slot);
    const where = at ? placed(at) : LOOSE;
    const spot = jot?.at;
    const made = to.then((s) => onAdd(s.area, words, s.on, s.name));
    let next: Promise<Slot> | null = null;
    if (then === "under") next = aim.current = made.then(async (id) => { const s = await to; return !id ? { ...s, name: undefined } : s.area ? { area: s.area, on: id } : { area: id, on: null }; });
    void made.then((id) => {
      const [open, jot] = [now.current.open, jots.current];
      const here = where === (jot ? LOOSE : writes(open) ? placed(open) : "");
      if (id) {
        if (!here) return;
        wrote.current = [...wrote.current, id];
        return setCame({ id, read: false, pen: next && next === aim.current ? "goes" : "stays", at: spot });
      }
      const all = (had: string | undefined) => [had?.trim(), words].filter(Boolean).join("\n");
      if (!here) return keepHalf(where, all(halfOf(where)));
      typed.current = all(typed.current);
      setNib((n) => n + 1);
    });
    typed.current = "";
    setNib((n) => n + 1);
    // the next one written there stands under this one
    if (spot) setJot((j) => j && { ...j, at: { x: spot.x, y: spot.y + JOTS } });
    if (then === "out" && up) turns(up);
    return true;
  };
  const keep = (then: Then): boolean => {
    if (jot || open?.as === "new") return write(then);
    if (open?.as === "words") reworded();
    return true;
  };
  const reworded = () => {
    if (!open || open.as !== "words") return;
    theirs(open.id);
    const words = typed.current.trim();
    if (!words) return;
    const again = open;
    const twig = tree.twigs.get(open.id)!;
    const where = placed(open);
    // until it was taken it waits there
    keepHalf(where, words);
    /** Refused: what was typed stands in its field again, unless one writes elsewhere by now: then it waits. */
    const back = () => {
      if (writes(now.current.open)) return;
      typed.current = words;
      setOpen(again);
    };
    {
      const same = words === wasIn(open);
      turnTo(isArea(twig.id) ? null : { id: open.id, as: "read" }, true);
      wants.current = open.id;
      if (same) return dropHalf(where);
      void onReword(open.id, words).then((done) => {
        if (!done) return back();
        dropHalf(where);
        if (which === "clash") pass();
      });
    }
  };
  /** Writes over the map what belongs nowhere yet. */
  const jotAt = (x: number | null, y: number, at: Spot | null) => {
    const focus = document.activeElement;
    turnTo(null);
    typed.current = halfOf(LOOSE) ?? "";
    setJot({ x, y, at, focus });
  };

  // ---------- what rests on what ----------
  /** Tied one way or the other. */
  const areTied = (a: string, b: string) => lab.links.some((l) => (l.point === a && l.on === b) || (l.point === b && l.on === a));
  /** A decision; with a place in the middle its branches are some too. */
  const isDecision = (id: string) => {
    const twig = tree.twigs.get(id);
    return !!twig && (/^(one|sub)$/.test(twig.kind) || (twig.kind === "area" && !!props.middle)) && !twig.empty && twig.sign?.how !== "comes";
  };
  const isArea = (id: string) => tree.twigs.get(id)!.kind === "area" && !props.middle;
  const restsOn = (id: string, on: string) => {
    if (areTied(id, on)) return void turnTo({ id: on, as: "drop", of: id });
    turnTo({ id, as: "read" }, true);
    wants.current = id;
    // it may hang on that one now, which may be folded
    void onTie(id, on).then((done) => done && setCame({ id, read: true }));
  };
  /** What it rests on is to be chosen: the keyboard is in the field. */
  const tie = (id: string) => {
    if (turnTo({ id, as: "tie" })) wants.current = id;
  };
  /** The area it belongs in is to be chosen. */
  const choosesArea = (id: string) => {
    if (turnTo({ id, as: "into" })) wants.current = id;
  };
  const movesTo = (id: string, area: string, read: boolean) => void onInto(id, area).then((done) => done && setCame({ id, read }));
  const areasFor = (id: string) => (typed: string) => {
    const words = typed.trim().toLocaleLowerCase();
    const all = tree.areas.map((a) => tree.twigs.get(a)!).filter((a) => a.id !== tree.twigs.get(id)!.area && a.sign?.how !== "comes" && a.id !== LAB_LOOSE);
    // one beginning with it comes before one that only has it somewhere
    const at = (a: { name: string }) => a.name.toLocaleLowerCase().indexOf(words);
    return { fits: all.filter((a) => at(a) >= 0).sort((a, b) => (words ? +(at(a) > 0) - +(at(b) > 0) : 0)).map((a) => ({ id: a.id, name: a.name })), tied: [] };
  };
  const fitsFor = (id: string) => (typed: string) => {
    const all = findIn(tree, typed).filter((x) => x !== id && isDecision(x)).map((x) => ({ id: x, name: tree.twigs.get(x)!.name }));
    return { fits: all.filter((x) => !areTied(id, x.id)).slice(0, OFFERED), tied: all.filter((x) => areTied(id, x.id)) };
  };

  const [cursor, setCursor] = useState<string>(HEART);
  const go = useCallback((id: string) => {
    setCursor(id);
    wants.current = id;
  }, []);

  // ---------- finding one ----------
  const [finding, setFinding] = useState<{ typed: string; at: string | null; from: Stand<Open> | null; focus: Element | null } | null>(null);
  const hits = useMemo(() => (finding ? findIn(tree, finding.typed) : []), [tree, finding]);
  /** While something is typed: what fits, and the way to it. */
  const fits = useMemo(() => (finding?.typed.trim() ? new Set(hits.flatMap((id) => wayIn(tree, id))) : null), [finding, hits, tree]);
  const find = () => {
    const field = root.current?.querySelector<HTMLInputElement>(".lm-mind-find input");
    if (field) return field.select();
    const from = stand();
    turnTo(null);
    setFinding({ typed: "", at: null, from, focus: document.activeElement });
  };
  const step = (by: 1 | -1) => {
    if (!finding || !hits.length) return;
    const n = finding.at ? hits.indexOf(finding.at) : by > 0 ? -1 : 0;
    const id = hits[(n + by + hits.length) % hits.length]!;
    // the only one that fits, and one stands at it: it is read
    if (id === finding.at) {
      setFinding(null);
      push(finding.from);
      return goTo(id);
    }
    setFinding({ ...finding, at: id });
    // the way to it is unfolded, and one goes there
    const to = openTo(tree, mine(id), [id]);
    const fly: Intent["fly"] = (at) => clear(middleOf(at.at.get(id)!, READS.goes), at, [nameBox(at.at.get(id)!)]);
    if (!laid.at.has(id)) {
      map.next({ to: id, fly });
      keepFolds(to.folds, id);
    } else canvas.current!.fly(fly(laid, canvas.current!.camera())!);
  };
  const found = (stay: boolean) => {
    if (!finding) return;
    setFinding(null);
    if (stay && finding.at) return push(finding.from), go(finding.at);
    if (finding.from && (finding.at || finding.from.open)) return goBack(finding.from);
    if (finding.focus instanceof HTMLElement && finding.focus.isConnected) finding.focus.focus({ preventScroll: true });
  };
  const leavesFind = useRef(() => undefined as void);
  leavesFind.current = () => found(false);
  const finds = useRef(find);
  finds.current = find;
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "f") return;
      const on = document.activeElement;
      // where the page has another field or layer, its keys are its own
      if (on && on !== document.body && !root.current?.contains(on)) return;
      e.preventDefault();
      finds.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    const card = (id: string, list: ListOf) => {
      if (seeks.current?.([id], "read")) return true;
      if (!now.current.tree.twigs.has(id)) return false;
      const here = stand();
      if (here) push({ ...here, list });
      goTo(id);
      return true;
    };
    useWalking.setState({ card, see: (id) => shown_.current([id]) });
    return () => useWalking.setState({ card: null, see: null });
  }, [stand, push, goTo]);

  // ---------- what waits, one after the other ----------
  const walking = useWalking();
  const { which, nth } = walking;
  const [walk, setWalk] = useState<{ passed: ReadonlySet<string>; now: Stop | null; since: number }>({ passed: new Set(), now: null, since: 0 });
  const [ended, setEnded] = useState("");
  const endedAt = useRef(0);
  const lastStep = useRef(lab.last?.n ?? 0);
  lastStep.current = lab.last?.n ?? 0;
  const stops = useMemo(() => (which ? stopsOf(which, lab, again) : null), [which, lab, again]);
  const stop_ = which ? walk.now : null;
  const caused = useRef(new Set<string>());
  const begun = useRef(0);
  const list = useRef(onList);
  list.current = onList;
  useEffect(() => {
    useWalking.setState({ list: (of) => list.current(of) });
    return () => useWalking.setState({ list: null, which: null });
  }, []);
  const endOf = useCallback((words: string) => {
    setWalk({ passed: new Set(), now: null, since: 0 });
    setEnded(words);
    endedAt.current = lastStep.current;
    endWalk();
    const id = now.current.open?.id;
    if (turnTo(null, true) && id) wants.current = id;
  }, [turnTo]);
  useEffect(() => {
    if (!which || !stops || !ready) return;
    const anew = begun.current !== nth;
    begun.current = nth;
    if (anew) {
      caused.current = new Set();
      setEnded("");
    }
    const had = anew ? { passed: new Set<string>(), now: null, since: lab.last?.n ?? 0 } : walk;
    // what the person's own last step brought about comes first
    if (lab.last?.source === "hand" && lab.last.n > had.since) for (const c of lab.last.changed) if (c.what === "changed" || c.what === "out") caused.current.add(c.id);
    const still = had.now && !had.passed.has(had.now.id) ? stops.find((s) => s.id === had.now!.id) : undefined;
    const { tree, laid } = now.current;
    const to = still ?? (which === "open" ? stops.find((s) => !had.passed.has(s.id)) : nextOf(stops, had.passed, canvas.current!.camera(), (id) => laid.at.get(standsFor(tree, laid.at, id) ?? HEART), caused.current));
    if (!to) {
      const left = stops.filter((s) => had.passed.has(s.id)).length;
      return endOf(left ? t("lab.says.walk.left", { n: left }) : t(DONE[which]));
    }
    if (anew || to !== had.now) setWalk({ ...had, now: to });
    if (anew) leaves(WALK);
    if (!still) goTo(to.points[0]!, "read", true);
  }, [which, nth, stops, walk, lab, ready, endOf, goTo, leaves]);
  useEffect(() => {
    if (!ended) return;
    // no longer true once another step was made
    if (endedAt.current !== (lab.last?.n ?? 0)) return setEnded("");
    const id = setTimeout(() => setEnded(""), SAYS);
    return () => clearTimeout(id);
  }, [ended, lab.last?.n]);
  const pass = () => stop_ && setWalk((w) => ({ ...w, passed: new Set([...w.passed, stop_.id]) }));
  const passes = useRef(pass);
  passes.current = pass;
  const stops_ = stop_ !== null;
  useEffect(() => {
    if (!stops_) return;
    useWalking.setState({ pass: () => void passes.current() });
    return () => useWalking.setState({ pass: null });
  }, [stops_]);
  const stopped = (s: Stop): Stopped => ({ head: t(HEAD[which!]), left: stops!.filter((x) => x.id !== s.id && !walk.passed.has(x.id)).length, why: whyOf(which!, s, lab), besides: which === "again" ? besides(lab, was, s.about) : [] });
  const stopActs = (s: Stop, id: string): Act[] => {
    const change = (id: string, word: string): Act => ({ word, act: () => goTo(id, "words") });
    const next: Act = { word: t("lab.says.walk.next"), act: pass };
    if (which === "drafts") return [{ word: t("lab.says.walk.keep"), first: true, act: () => onKeep(s.id, true) }, { word: t("lab.says.walk.leave"), act: () => onKeep(s.id, false) }, change(id, t("lab.map.rewrite")), next];
    if (which === "again") return [{ word: t("lab.says.walk.holds"), first: true, act: () => onHolds([s.id]) }, change(id, t("lab.says.walk.change")), next];
    if (which === "ideas") return [{ word: t("lab.idea.take"), first: true, act: () => onIdea(id, true) }, { word: t("lab.idea.refuse"), act: () => onIdea(id, false) }, { word: t("lab.map.about"), act: () => onAbout(id) }, next];
    if (which === "open") return [{ word: t("lab.open.with"), first: true, act: () => onAbout(id) }, change(id, t("lab.open.own")), next];
    if (which === "loose") return [{ word: t("lab.mind.tie"), key: "R", first: true, act: () => tie(id) }, change(id, t("lab.map.rewrite")), { word: t("lab.mind.addOn"), key: "Insert", act: () => turnTo({ id, as: "new" }) }, { word: outWord(id), act: () => onOut(id) }, next];
    const other = s.points.find((p) => p !== id)!;
    const askHer = () => {
      endOf("");
      s.points.forEach(onAbout);
    };
    return [change(id, t("lab.says.walk.this")), change(other, t("lab.says.walk.that")), { word: t("lab.says.walk.ask"), act: askHer }, next];
  };

  // ---------- there and back ----------
  const from = useAttention((s) => s.from);
  /** Two steps of the same leading are one journey. */
  const leadOf = useRef(0);
  const ledBy = useRef(false);
  const goBack = useCallback((to: Stand<Open>) => {
    const { tree, kept, led, open } = now.current;
    useAttention.setState({ from: null });
    ledBy.current = false;
    setSpoken(new Set());
    onHold(false);
    goesTo.current = null;
    lets.current();
    if (jots.current || writes(open)) turnTo(null);
    const next = to.open && tree.twigs.has(to.open.id) ? to.open : null;
    const wasKept = to.own ? kept : to.kept;
    const wasLed = to.own ? led : to.led;
    const folded = !sameFolds(withOpen(tree, kept, led), withOpen(tree, wasKept, wasLed));
    if (!sameFolds(kept, wasKept)) onFolds(wasKept);
    setLed(wasLed);
    setOpen(next);
    setFinding(null);
    const focus = next?.id ?? to.focus;
    const has = !!focus && tree.twigs.has(focus);
    // where branches go back in or a card opens, the camera goes with them
    if (folded || !sameOpen(open, next)) {
      if (has) wants.current = focus;
      return map.next({ fly: (at) => viewAgain(to, at) });
    }
    map.take();
    canvas.current?.fly(viewAgain(to, now.current.laid));
    if (has) nameIs(root.current, focus)?.focus({ preventScroll: true });
  }, [map, onFolds, onHold, turnTo]);
  const back = useCallback(() => {
    const to = trailed.current[trailed.current.length - 1];
    if (!to) return;
    setTrail((had) => had.slice(0, -1));
    if (to.journey === WALK && useWalking.getState().which) endOf("");
    goBack(to);
    if (to.list) list.current(to.list);
  }, [goBack, endOf]);
  const askId = ask?.id;
  useEffect(() => {
    if (!askId || !ready) return;
    const where = () => (docked ? shown_.current([askTwig({ id: askId })]) : visit_.current(askTwig({ id: askId })));
    useAttention.setState({ where });
    return () => useAttention.setState({ where: null });
  }, [askId, ready, docked]);
  useEffect(() => () => useAttention.setState({ from: null }), []);
  /** The question for the others that may be asked about it: they stand beside it, on the side away from what it hangs on. */
  const ground = useMemo<Ground>(
    () => ({
      moves: (heard) => {
        const off = [canvas.current?.watch(heard), map.watch(heard)];
        return () => off.forEach((f) => f?.());
      },
      aside: () => {
        const [c, { laid, open, tree }] = [canvas.current, now.current];
        const box = open && laid.at.get(open.id);
        // she leads, or a wish did: the map is where that brought it
        const led = useLeading.getState().seq !== null || useWished.getState().line !== null || (ledBy.current && useAttention.getState().from);
        if (!c || !box || led) return;
        const [view, camera] = [c.view(), c.camera()];
        const { size, insets: i } = view;
        const s = boxToScreen(camera, view, box);
        const left = tree.twigs.get(open.id)!.side > 0 === flip;
        const lacks = left ? BESIDE - s.x : s.x + s.w + BESIDE - size.w;
        // only where all of the question still finds room
        const seen = s.x < size.w && s.x + s.w > 0 && s.y < size.h && s.y + s.h > 0;
        if (!seen || lacks <= 0 || i.left + i.right + s.w + BESIDE > size.w) return;
        map.take();
        c.fly(panBy(camera, view, left ? lacks : -lacks, 0));
      },
    }),
    [map, flip],
  );
  /** The person took the map: whoever led it does not go on, and its light goes out. */
  const hand_ = useRef(false);
  const takes = () => {
    hand_.current = true;
    goesTo.current = null;
    if (spoken.size) setSpoken(new Set());
  };
  /** The map was moved by hand since the keyboard came to where it is. */
  const away = useRef(false);
  /** A hand on the map means they stay here. */
  const touched = (e: { target: EventTarget }) => {
    untouched.current = false;
    away.current = true;
    map.take();
    takes();
    if (from && !(e.target as Element).closest("[data-panel]")) useAttention.setState({ from: null });
  };
  const backs = useRef(() => undefined as void);
  backs.current = () => {
    if (walking.which && !open) endOf("");
    back();
  };
  useEffect(() => {
    // the way back as everywhere else; the window itself would leave the project
    const key = (e: globalThis.KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.key !== (flip ? "ArrowRight" : "ArrowLeft")) return;
      const field = document.activeElement?.closest("input, textarea, [contenteditable]");
      if (field && !field.closest(".lm-mind-find")) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) (field ? leavesFind : backs).current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [flip]);

  // her panel was opened: what her question belongs to moves into the part that is still free
  const wasDocked = useRef(docked);
  useEffect(() => {
    if (docked === wasDocked.current) return;
    wasDocked.current = docked;
    const [c, { laid, tree }] = [canvas.current, now.current];
    const id = askId ? askTwig({ id: askId }) : null;
    if (!docked || !c || !id || !laid.at.has(id)) return;
    const up = tree.twigs.get(id)!.up!;
    const [box, all] = [laid.at.get(id)!, boundsOf([laid.at.get(id)!, laid.at.get(up)!])];
    const { size, insets: i } = c.view();
    const holds = all.w * c.camera().z <= size.w - i.left - i.right - 2 * PAD;
    c.fly(bring(c.camera(), c.view(), holds ? all : box, PAD));
  }, [docked, askId, insets]);

  // ---------- what she did ----------
  const goesTo = useRef<{ ids: readonly string[]; all: boolean; fresh?: ReadonlySet<string>; flown?: boolean; laid?: Laid; to?: readonly string[] } | null>(null);
  /** Where what the last answer brought lies, when one view cannot show it: which one is seen, and which were. */
  const [places, setPlaces] = useState<{ of: readonly (readonly string[])[]; at: number; seen: ReadonlySet<number> } | null>(null);
  const aims = useRef(0);
  useEffect(() => () => window.clearTimeout(aims.current), []);
  const sees = useCallback((id: string) => {
    const [c, box] = [canvas.current, now.current.laid.at.get(id)];
    return !!c && !!box && inside(c.camera(), c.view(), { ...box, w: box.tw, h: box.th }, 0);
  }, []);
  /** The answer whose doing is said until the person goes on: its step. */
  const [brought, setBrought] = useState<number | null>(null);
  /** What stood there before the design changed last. */
  const stood = useRef<ReadonlySet<string>>(new Set());
  /** The names of all that ever stood there: what an answer took out is named too. */
  const names = useRef(new Map<string, string>());
  const news = useNews({
    lab,
    under: covered,
    meant: read,
    sees,
    came: (ids, go, taken) => {
      const { tree } = now.current;
      const all = ids.filter((id) => tree.twigs.has(id));
      // of an answer what is new comes first, also before what only says something else now
      const fresh = all.filter((id) => !stood.current.has(id));
      const here = taken && fresh.length ? [...fresh, ...all.filter((id) => !fresh.includes(id))] : all;
      if (taken) {
        setSpoken(new Set(all));
        setBrought(lab.last?.n ?? null);
        setPlaces(null);
      }
      const to = openTo(tree, props.folds, here);
      if (to.opened.length) onFolds(to.folds);
      goesTo.current = go ? { ids: here, all: taken, fresh: new Set(fresh) } : null;
      // after an answer first its line stands there, so that no name comes to lie under it
      if (go && !to.opened.length && !taken) goThere();
    },
  });
  useEffect(() => {
    stood.current = new Set([...lab.areas, ...lab.points].map((r) => r.id));
    for (const r of [...lab.areas, ...lab.points]) names.current.set(r.id, r.name);
  }, [lab]);
  /** To what she did, unless some of it is in sight; of what the person's answer brought all has to be. */
  const goThere = () => {
    const [to_, c] = [goesTo.current, canvas.current];
    // the way to some of it is still being unfolded: it is gone to once all of it stands there
    if (to_?.all && to_.ids.some((id) => now.current.tree.twigs.has(id) && !now.current.laid.at.has(id))) return;
    if (to_?.all) {
      // branches still unfold, fold and make room for a while after an answer: until they rest it is gone to anew
      window.clearTimeout(aims.current);
      aims.current = window.setTimeout(() => (goesTo.current = null), AIMS);
    } else goesTo.current = null;
    if (to_?.all && c) {
      const here = to_.ids.filter((id) => now.current.laid.at.has(id));
      if (!here.length) return;
      // seen on the way there is not seen once more has unfolded
      if (!to_.flown && c.camera().z >= FLOOR && here.every(sees)) {
        const [at, to] = [c.camera(), clear(c.camera(), now.current.laid, here.map((id) => nameBox(now.current.laid.at.get(id)!)))];
        return to === at ? undefined : c.fly(to);
      }
      leaves(ANSWER + (lab.last?.n ?? 0));
      map.take();
      to_.flown = true;
      const { laid } = now.current;
      if (to_.laid !== laid) {
        const of = placesIn(laid, here, to_.fresh);
        Object.assign(to_, { laid, to: of[0] });
        setPlaces(of.length > 1 ? { of, at: 0, seen: new Set([0]) } : null);
      }
      return c.fly(placeAt(laid, to_.to!));
    }
    const ids = to_?.ids;
    const boxes = (ids ?? []).flatMap((id) => now.current.laid.at.get(id) ?? []);
    if (!c || !boxes.length || ids!.some(sees)) return;
    leaves();
    const to = fit(boundsOf(boxes), c.view(), { most: Math.max(READABLE, Math.min(1, c.camera().z)), pad: PAD });
    c.fly(clear(to.z >= READABLE ? to : bring({ ...middleOf(boxes[0]!, READABLE) }, c.view(), boxes[0]!, PAD), now.current.laid, [nameBox(boxes[0]!)]));
  };
  useEffect(() => {
    if (goesTo.current) goThere();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once everything it takes is unfolded
  }, [laid, brought, free, places]);

  /** What an answer brought, put together as one can see it at a size that can be read. */
  const placesIn = (at: Laid, ids: readonly string[], fresh?: ReadonlySet<string>): string[][] => {
    const { size, insets: i } = below(canvas.current!.view(), barsOf(root.current!), LEFT);
    const came = ids.map((id) => ({ id, ...nameBox(at.at.get(id)!), counts: (fresh?.has(id) ? 1 : 0.3) + tree.twigs.get(id)!.carries / 1000 }));
    return placesOf(came, (size.w - i.left - i.right - 2 * PAD) / FLOOR, (size.h - i.top - i.bottom - 2 * PAD) / FLOOR);
  };
  /** All of these, as near as they fit, with the names of their areas where those still find room. */
  const placeAt = (at: Laid, ids: readonly string[]): Camera => {
    const view = canvas.current!.view();
    const free = below(view, barsOf(root.current!), LEFT);
    const boxes = ids.flatMap((id) => { const p = at.at.get(id); return p ? [nameBox(p)] : []; });
    const areas = [...new Set(ids.map((id) => tree.twigs.get(id)?.area))].flatMap((id) => { const p = id && at.at.get(id); return p ? [nameBox(p)] : []; });
    const aim = (of: readonly Box[]) => fit(boundsOf(of), free, { most: READS.goes, pad: PAD });
    const wide = aim([...boxes, ...areas]);
    const near = wide.z >= FLOOR ? wide : aim(boxes);
    // as near as it goes, and further away where a name would lie half under the line over it
    const zs = Array.from({ length: 8 }, (_, i) => Math.max(FLOOR, near.z - i * 0.04)).filter((z, i, all) => all.indexOf(z) === i);
    return freest(zs.map((z) => clear(seenFrom({ ...near, z }, free, view), at, boxes, undefined, undefined, free.insets)), at);
  };
  /** To the next of them nobody saw yet. */
  const nextPlace = () => {
    if (!places) return;
    const n = places.of.length;
    const to = Array.from({ length: n - 1 }, (_, k) => (places.at + k + 1) % n).find((k) => !places.seen.has(k));
    if (to === undefined) return;
    const ids = places.of[to]!.filter((id) => laid.at.has(id));
    setPlaces({ ...places, at: to, seen: new Set([...places.seen, to]) });
    goesTo.current = null;
    if (!ids.length) return;
    if (!offers) setSpoken(new Set(places.of.flat()));
    setCursor(ids[0]!);
    leaves(ANSWER + (lab.last?.n ?? 0));
    map.take();
    canvas.current!.fly(placeAt(laid, ids));
  };

  /** The view from which these are seen: one of them near, a branch with what hangs on it, or all there is. */
  const sight = (at: Laid, ids: readonly string[], near: Near): Camera => {
    const view = canvas.current!.view();
    if (near === "whole") return wholeAt(at);
    const { tree } = now.current;
    const first = at.at.get(ids[0]!)!;
    const box = boundsOf((near === "area" ? ids.flatMap((id) => under(tree, id)) : ids).flatMap((id) => at.at.get(id) ?? []));
    const f = fit(box, view, { most: READS.goes, pad: PAD });
    // spread over several areas they are seen from afar, by their marks: beside one of them the others would be out of sight
    if (f.z < READABLE && new Set(ids.map((id) => tree.twigs.get(id)!.area)).size > 1) return wholeAt(at);
    return clear(f.z >= READABLE ? f : near === "area" ? bring({ ...f, z: READABLE }, view, first, PAD) : middleOf(first, READS.goes), at, [nameBox(first)]);
  };
  /** The person wants to see what would come, or what came: there is a way back. */
  const goSee = (ids: readonly string[]) => {
    if (props.onSeek?.(ids, "near")) return;
    const here = ids.filter((id) => tree.twigs.has(id));
    if (!here.length) return;
    leaves();
    onHold("there");
    setSpoken(new Set(here));
    // gone to by its name, its place is seen
    const nth = places?.of.findIndex((of) => here.some((id) => of.includes(id))) ?? -1;
    if (places && nth >= 0) setPlaces({ ...places, at: nth, seen: new Set([...places.seen, nth]) });
    const to = openTo(tree, folds, here);
    if (to.opened.length) {
      // the way to it is unfolded, and folds back in with "Back"
      map.next({ to: here[0]!, fly: (at) => sight(at, here, "area") });
      return setLed((led) => new Set([...led, ...to.opened]));
    }
    map.take();
    canvas.current!.fly(sight(laid, here, "area"));
  };

  shown_.current = goSee;
  // the middle was changed for these: they are gone to once they stand here
  const sought = useRef(props.seek ?? null);
  useEffect(() => {
    const to = sought.current;
    if (!ready || !to) return;
    const id = setTimeout(() => {
      sought.current = null;
      if (to.as === "read") goTo(to.ids[0]!);
      else goSee(to.ids);
    }, 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as this map begins
  }, [ready]);

  // she offers something: one is taken to where it would stand, unless all of it is in sight
  const offers = parts.length > 0;
  const hadOffer = useRef(offers);
  const shows = useRef(() => undefined as void);
  shows.current = () => {
    const ids = hers.touched.filter((id) => laid.at.has(id));
    if (!ids.length || writing() || ids.every((id) => sees(id))) return;
    untouched.current = false;
    leaves();
    map.take();
    // over several areas they are gone through as the places of an answer are
    const of = placesIn(laid, ids);
    setPlaces(of.length > 1 ? { of, at: 0, seen: new Set([0]) } : null);
    canvas.current!.fly(of.length > 1 ? placeAt(laid, of[0]!) : sight(laid, ids, "near"));
  };
  useEffect(() => {
    if (offers === hadOffer.current) return;
    hadOffer.current = offers;
    setPlaces(null);
    if (!offers || !ready) return;
    // once the branches have made room for it
    const id = setTimeout(() => shows.current(), MAKES_ROOM + 40);
    return () => clearTimeout(id);
  }, [offers, ready]);

  // ---------- led without a hand on it ----------
  const whose = useRef<Whose>("theirs");
  const leads: Lead = {
    begin: (by) => {
      whose.current = by;
      hand_.current = false;
      setSpoken(new Set());
      leadOf.current++;
      ledBy.current = true;
    },
    show: (ids, near) => {
      if (writing()) return;
      // what is too deep for this map is shown on one where its surroundings can be read
      if (ids.length && seeks.current?.(ids, near)) return;
      if (!ids.length && near === "whole" && props.middle) return props.onInto_?.(null);
      const { tree, folds, laid } = now.current;
      const here = ids.filter((id) => tree.twigs.has(id));
      if (!ids.length) {
        setSpoken(new Set());
        if (near !== "whole") return;
        untouched.current = false;
        leaves(LEAD + leadOf.current);
        map.take();
        return canvas.current!.fly(sight(laid, [], "whole"));
      }
      if (!here.length) return;
      setSpoken(new Set(here));
      const [c, to] = [canvas.current!, openTo(tree, folds, here)];
      const all = near === "whole" ? [...laid.at.keys()] : near === "area" ? here.flatMap((id) => under(tree, id)) : here;
      if (!to.opened.length && (near === "whole" || c.camera().z >= READABLE) && all.every((id) => !laid.at.has(id) || sees(id))) return;
      untouched.current = false;
      leaves(LEAD + leadOf.current);
      const fly = (at: Laid) => sight(at, here, near);
      if (!to.opened.length) {
        map.take();
        return c.fly(fly(laid));
      }
      map.next({ to: here[here.length - 1]!, fly });
      if (whose.current === "hers") return setLed((led) => new Set([...led, ...to.opened]));
      const kept = here.reduce((f, id) => openTo(tree, withOpen(tree, f, wayIn(tree, id).filter((k) => led.has(k))), [id]).folds, props.folds);
      onFolds(kept);
    },
    depth: (d) => {
      if (writing()) return;
      leaves(LEAD + leadOf.current);
      deep(d);
    },
    zoom: (by) => {
      untouched.current = false;
      leaves(LEAD + leadOf.current);
      canvas.current!.zoom(by);
    },
    move: (x, y) => {
      untouched.current = false;
      leaves(LEAD + leadOf.current);
      const c = canvas.current!;
      const { size } = c.view();
      c.fly(panBy(c.camera(), c.view(), -x * size.w * MOVES, -y * size.h * MOVES));
      return true;
    },
    next: (by) => {
      const { pass } = useWalking.getState();
      if (!pass) return false;
      if (by > 0) pass();
      else back();
      return true;
    },
    read: (id) => {
      if (writing()) return;
      if (id === null) return void (open && turnTo(null));
      if (seeks.current?.([id], "read")) return;
      const { tree, folds } = now.current;
      if (!tree.twigs.has(id) || tree.twigs.get(id)!.sign?.how === "comes") return;
      leaves(LEAD + leadOf.current);
      setSpoken(new Set([id]));
      // the keyboard stays where the person has it: they may be writing the next wish
      const to = openTo(tree, folds, [id]);
      turnTo({ id, as: "read" });
      if (whose.current === "theirs") {
        keepFolds(openTo(tree, mine(id), [id]).folds, id);
      } else if (to.opened.length) setLed((led) => new Set([...led, ...to.opened]));
    },
    back: () => writing() || back(),
    held: () => hand_.current || writing(),
  };
  /** Words stand in a field that nobody kept yet. */
  const writing = (): boolean => {
    if (!open || open.as === "read") return false;
    return typed.current !== wasIn(open);
  };
  const leading = useRef(leads);
  leading.current = leads;
  useEffect(() => {
    if (!ready) return;
    const lead: Lead = {
      begin: (by) => leading.current.begin(by),
      show: (ids, near) => leading.current.show(ids, near),
      depth: (d) => leading.current.depth(d),
      zoom: (by) => leading.current.zoom(by),
      move: (x, y) => leading.current.move!(x, y),
      next: (by) => leading.current.next!(by),
      read: (id) => leading.current.read(id),
      back: () => leading.current.back(),
      held: () => leading.current.held(),
    };
    leadMap(lead);
    return () => leadMap(null);
  }, [ready]);

  // ---------- what is said of all of it ----------
  const lost = parts.length - hers.parts;
  const refused = useLab((s) => s.refused);
  const more = would && lost > 0 ? t(hers.parts ? "lab.says.lost" : "lab.says.list", { n: lost }) : "";
  /** What the last answer brought. A refusal of what came after it is said before it. */
  const did = brought !== null && brought === lab.last?.n && !refused ? didSay(shakenBy(lab.last.changed, again), (id) => own.twigs.get(id)?.name ?? names.current.get(id), lab.last.ended) : null;
  const more_ = (did || offers) && places && places.seen.size < places.of.length;
  // first all it brought, then what she asks next: one key goes through both
  const goOn: Act[] = more_
    ? [{ word: t("lab.says.place.next"), key: "N", act: nextPlace }]
    : did && ask && !docked
      ? [{ word: t("lab.says.next"), key: "N", act: () => (setBrought(null), setSpoken(new Set()), visit(askTwig(ask))) }]
      : [];
  const goesOn = useRef<(() => void) | undefined>(undefined);
  goesOn.current = stop_ ? undefined : goOn[0]?.act;
  const writesOn = useRef(() => undefined as void);
  writesOn.current = () => jotAt(null, 0, null);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      // by its place on the keyboard: letters differ from one way of writing to another
      const goes = { KeyN: goesOn.current, KeyW: writesOn.current }[e.code];
      if (!goes || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const on = document.activeElement;
      if (on && on !== document.body && (!root.current?.contains(on) || on.closest("input, textarea, [contenteditable]"))) return;
      e.preventDefault();
      goes();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const does_: Words = would ? [...wouldSay(would, (id) => (own.twigs.get(id) ?? tree.twigs.get(id))?.name), ...(more ? [more] : [])] : [];
  const turns = useMemo(() => (would && !offers ? turnsOf(lab, would) : []), [would, offers, lab]);
  const bottom: Words = stop_ ? [] : does_.length ? does_ : ended ? [ended] : (did ?? []);
  const bottomActs: Act[] = stop_
    ? [...(read && stop_.points.includes(read) ? [] : [{ word: t("lab.says.walk.to"), act: () => (leaves(), goTo(stop_.points[0]!, "read", true)) }]), { word: t("lab.says.walk.all"), act: () => onList(which!) }, { word: t("lab.says.walk.stop"), act: () => endOf("") }]
    : goOn;
  const madeWords = news.made.flatMap((id) => nameIn(lab, id) ?? []);

  // ---------- what can be done with what is read ----------
  /** What rests on it would lose its ground: said before it is pressed. */
  const outWord = (id: string) => takeOutWords(tree.twigs.get(id)!.near, tree.twigs.get(id)!.carries);
  const areas = tree.areas.map((id) => tree.twigs.get(id)!);
  const isDeep = (id: string) => !!props.onInto_ && id !== HEART && tree.twigs.get(id)!.below >= DEEP && tree.twigs.get(id)!.kids.some((k) => tree.twigs.get(k)!.kids.length > 0);
  const actsOf = (id: string): Act[] => {
    const twig = tree.twigs.get(id)!;
    const others = areas.filter((a) => a.id !== twig.area && a.id !== id && a.sign?.how !== "comes");
    if (twig.empty)
      return [
        { word: t("lab.empty.ask"), first: true, act: () => onAbout(id) },
        { word: t("lab.empty.write"), key: "Insert", act: () => turnTo({ id, as: "new" }) },
        { word: t("lab.empty.none"), act: () => props.onWithout?.(id) },
      ];
    if (stop_?.points.includes(id)) return stopActs(stop_, id);
    if (twig.kind === "idea")
      return [
        { word: t("lab.idea.take"), first: true, act: () => onIdea(id, true) },
        { word: t("lab.idea.refuse"), act: () => onIdea(id, false) },
        { word: t("lab.map.about"), act: () => onAbout(id) },
      ];
    return [
      ...(again.has(id) ? [{ word: t("lab.says.walk.holds"), first: true, act: () => onHolds([id]) }] : []),
      ...(twig.draft ? [{ word: t("lab.map.keepIt"), first: !again.has(id), act: () => onKeep(id, true) }, { word: t("lab.map.leaveIt"), act: () => onKeep(id, false) }] : []),
      ...(isDeep(id) ? [{ word: t("lab.inside.go"), key: "O", act: () => props.onInto_?.(id) }] : []),
      { word: t(twig.open ? "lab.open.with" : "lab.map.about"), first: twig.open, act: () => onAbout(id) },
      { word: t(twig.open ? "lab.open.own" : "lab.map.rewrite"), key: "F2", act: () => goTo(id, "words") },
      { word: t("lab.mind.addOn"), key: "Insert", act: () => turnTo({ id, as: "new" }) },
      { word: t("lab.mind.tie"), key: "R", act: () => tie(id) },
      ...(others.length ? [{ word: t(props.middle ? "lab.inside.move" : "lab.map.move"), key: "M", act: () => choosesArea(id) }] : []),
      ...(twig.draft ? [] : [{ word: outWord(id), act: () => onOut(id) }]),
    ];
  };
  /** Whatever the person does with it, the way to it is theirs from then on. */
  const ownAct = (id: string, a: Act): Act => ({ ...a, act: a.act && (() => (theirs(id), a.act!())), of: a.of?.map((x) => ownAct(id, x)) });
  /** With the reason of each, and the one most rests on first. */
  const tied = (id: string, way: "point" | "on"): Tied[] => {
    const all = new Map(lab.links.filter((l) => l[way] === id && l.point !== l.on).map((l) => [way === "point" ? l.on : l.point, l.why]));
    return [...all].flatMap(([k, why]) => (tree.twigs.has(k) ? [{ ...tree.twigs.get(k)!, why }] : [])).sort((a, b) => b.carries - a.carries);
  };
  const against = (id: string): Tied[] => (clash.get(id) ?? []).flatMap((k) => (tree.twigs.has(k) ? [{ id: k, name: tree.twigs.get(k)!.name }] : []));
  /** On a card of what she would change: its own words, and the new ones. */
  const wouldSayOf = (id: string): Stopped | undefined => {
    const to = would && offers && would.changes.has(id) ? turnsOf(lab, would).find((x) => x.id === id) : undefined;
    return to && { head: t("lab.offer.changes"), why: [], besides: [{ of: id, is: "still", words: to.was }, { of: id, is: "then", words: to.now }] };
  };
  /** Why one has to look at it again stands on its card, whichever way one came to it. */
  const againOf = (id: string): Stopped | undefined => {
    const about = again.get(id);
    return about && { head: t(HEAD.again), why: whyOf("again", { about, why: "" }, lab), besides: besides(lab, was, about) };
  };
  const noteOf = (id: string) => {
    if (open?.id !== id) return undefined;
    const twig = tree.twigs.get(id)!;
    if (twig.kind === "ask" && ask) return <Options key={key} ask={ask} about={asksOf(lab.space_id, ask.id)} ground={ground} picked={picked} meant={meant} waits={busy} onOver={onOver} onPick={onPick} onOwn={onOwn} onLater={onLater} />;
    if (open.as === "read") return <Note key={key} stop={stop_?.points.includes(id) ? stopped(stop_) : (wouldSayOf(id) ?? againOf(id))} name={twig.name} text={twig.empty ? t("lab.empty.says") : props.middle && twig.kind === "area" ? restOf(twig, lab) : twig.text} point={lab.points.find((p) => p.id === id)} lab={lab} away={props.away?.(id)} carries={(twig.kind === "one" || twig.kind === "sub") && !twig.empty ? { all: twig.carries, near: twig.near } : undefined} on={tied(id, "point")} by={tied(id, "on")} against={against(id)} acts={actsOf(id).map((a) => ownAct(id, a))} onGo={visit} />;
    if (open.as === "tie") return <Picker key={key} what="tie" name={twig.name} find={fitsFor(id)} onPick={(on) => restsOn(id, on)} onLeave={() => leave()} />;
    if (open.as === "into") return <Picker key={key} what="into" name={twig.name} find={areasFor(id)} onPick={(area) => (turnTo({ id, as: "read" }, true), (wants.current = id), movesTo(id, area, true))} onLeave={() => leave()} />;
    if (open.as === "drop") return <RestsOn key={key} name={tree.twigs.get(open.of)?.name ?? ""} onYes={areTied(open.of, id) ? undefined : () => restsOn(open.of, id)} onNo={() => leave()} />;
    return (
      <Pen
        key={key}
        old={open.as === "words"}
        label={open.as === "words" ? t("lab.map.reword", { name: isolated(twig.name) }) : twig.area ? t("lab.map.addTo", { area: isolated(tree.twigs.get(twig.area)!.name) }) : t("lab.mind.newArea")}
        apart={open.as === "words" && wasIn(open).includes("\n")}
        typed={typed}
        refused={refused}
        nib={nib}
        onKeep={keep}
        onLeave={() => (open.as === "new" ? ends() : leave())}
      />
    );
  };
  const nameOf = (id: string) => nameIs(root.current, id);
  /** The field or the answer that waits there, else its name. */
  const focusOn = (id: string) => {
    const name = nameOf(id);
    (name?.closest("[data-twig]")?.querySelector<HTMLElement>("[data-caret]") ?? name)?.focus({ preventScroll: true });
  };
  const leave = () => {
    const id = open?.as === "drop" ? open.of : open?.id;
    const to: Open | null = (open?.as === "words" && !isArea(open.id)) || open?.as === "tie" || open?.as === "into" ? { id: open!.id, as: "read" } : null;
    turnTo(to);
    if (id) stays_on(id);
  };
  /** The keyboard is on this name where one sees it, else on the ground: never on something out of sight. */
  const stays_on = (id: string) => {
    const el = sees(id) ? nameOf(id) : root.current?.querySelector<HTMLElement>(".lm-cv");
    el?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!ready) return;
    let late = 0;
    const look = () => {
      const on = document.activeElement;
      if (!root.current?.contains(on) || !on?.closest("[data-twig]") || on.closest("input, textarea, [role=treeitem]")) return;
      const [b, r] = [on.getBoundingClientRect(), root.current.getBoundingClientRect()];
      const out = b.right < r.left || b.left > r.right || b.bottom < r.top + free.top || b.top > r.bottom - free.bottom;
      if (out) root.current.querySelector<HTMLElement>(".lm-cv")?.focus({ preventScroll: true });
    };
    const off = canvas.current!.watch(() => {
      window.clearTimeout(late);
      late = window.setTimeout(look, 160);
    });
    return () => (window.clearTimeout(late), off?.());
  }, [ready, free]);

  // ---------- the hand ----------
  const does = useRef<Hand>({ press: () => undefined, unfold: () => undefined, add: () => undefined, into: () => undefined, sort: () => undefined, part: () => undefined });
  does.current = {
    part: (part, take) => busy || onPart(part, take),
    press: (id) => {
      const { kind, sign } = tree.twigs.get(id)!;
      takes();
      setCursor(id);
      // it is not there yet: nothing can be done with it but take it or leave it
      if (sign?.how === "comes") return;
      if (!isArea(id)) theirs(id);
      if (open?.as === "tie" && isDecision(id)) return id === open.id ? undefined : restsOn(open.id, id);
      // her panel has it, with all its answers
      if (kind === "ask" && docked) return toQuestion();
      if (open?.as === "into" && kind === "area") {
        const of = open.id;
        turnTo({ id: of, as: "read" }, true);
        return tree.twigs.get(of)!.area === id ? undefined : movesTo(of, id, true);
      }
      if (kind === "heart") sees_all();
      else if (isArea(id)) unfold(id);
      else {
        if (read !== id) leaves();
        turnTo(read === id ? null : { id, as: "read" });
      }
    },
    unfold,
    add: (id) => turnTo({ id, as: "new" }),
    into: (id) => props.onInto_?.(id),
    sort: () => busy || parts.length || onPlaces(tree.twigs.get(LAB_LOOSE)!.kids),
  };
  const hand = useMemo<Hand>(() => ({ press: (id) => does.current.press(id), unfold: (id) => does.current.unfold(id), add: (id) => does.current.add(id), into: (id) => does.current.into(id), sort: () => does.current.sort(), part: (part, take) => does.current.part(part, take) }), []);
  const mark = (id: string | null, as = "") => {
    for (const e of root.current?.querySelectorAll<HTMLElement>("[data-drop]") ?? []) e.removeAttribute("data-drop");
    if (id) nameOf(id)?.closest("[data-twig]")?.setAttribute("data-drop", as);
  };
  /** What stands free is said by where it stands, all else by how far it was moved. */
  const offOf = (id: string): Spot => offs.get(id) ?? (tree.twigs.get(id)!.up === LAB_LOOSE ? laid.at.get(id)! : { x: 0, y: 0 });
  const grab = (e: PointerEvent<HTMLElement>): Grab | null => {
    map.take();
    untouched.current = false;
    const id = (e.target as Element).closest(".lm-mind-name")?.closest<HTMLElement>("[data-twig]")?.dataset.twig;
    if (!id || id === HEART || tree.twigs.get(id)?.kind === "ask" || tree.twigs.get(id)?.kind === "idea" || tree.twigs.get(id)?.sign?.how === "comes") return null;
    const taken = canvas.current!.under(e);
    let from: ReadonlyMap<string, Spot> = new Map();
    let by: Spot = { x: 0, y: 0 };
    let drop: { is: "area" | "tie"; id: string; sure: boolean } | null = null;
    const twig = tree.twigs.get(id)!;
    return {
      begin: () => {
        const at = map.standing();
        from = new Map(under(tree, id).flatMap((k) => (at.has(k) ? [[k, at.get(k)!] as const] : [])));
      },
      move: (to, { alt }) => {
        by = to;
        map.pull(from, by);
        if (twig.kind === "area") return;
        // on the name of another area it goes there; on another decision it rests on that one: at once with Alt, else that is asked
        const p = { x: taken.x + by.x, y: taken.y + by.y };
        const over = [...map.standing()].find(([k, b]) => !from.has(k) && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.th)?.[0];
        const on = over ? tree.twigs.get(over)! : null;
        drop = !on ? null : isDecision(on.id) ? { is: "tie", id: on.id, sure: alt && !areTied(id, on.id) } : !alt && on.kind === "area" && on.id !== twig.area ? { is: "area", id: on.id, sure: true } : null;
        mark(drop?.id ?? null, drop?.is);
      },
      end: () => {
        mark(null);
        theirs(id);
        if (drop) {
          map.pull(from, { x: 0, y: 0 });
          if (!drop.sure) {
            if (turnTo({ id: drop.id, as: "drop", of: id })) wants.current = drop.id;
            return;
          }
          return void (drop.is === "tie" ? onTie(id, drop.id) : movesTo(id, drop.id, false));
        }
        // no name is left lying on another: it stands beside it
        const at = map.standing();
        const [moving, others] = [[...from.keys()].map((k) => ({ ...at.get(k)!, ...from.get(k)! })), [...at].filter(([k]) => !from.has(k)).map(([, b]) => b)];
        by = besideThem(moving, others, by);
        map.pull(from, by);
        const had = offOf(id);
        onMove(new Map([[id, { x: had.x + by.x, y: had.y + by.y }]]));
      },
      cancel: () => {
        mark(null);
        map.pull(from, { x: 0, y: 0 });
      },
    };
  };

  // ---------- the keys ----------
  const stop = laid.at.has(cursor) ? cursor : (wayIn(tree, cursor).find((id) => laid.at.has(id)) ?? HEART);
  // what a key asked for has the keyboard once it stands there
  useLayoutEffect(() => {
    const id = wants.current;
    if (!id || !laid.at.has(id) || waits) return;
    wants.current = null;
    setCursor(id);
    focusOn(id);
    if (read === id || map.bound()) return;
    const c = canvas.current;
    if (!c) return;
    const [box, camera] = [laid.at.get(id)!, c.camera()];
    if (camera.z >= READABLE && inside(camera, c.view(), box)) return;
    map.take();
    c.fly(bring(camera.z < READABLE ? middleOf(box, READS.stays) : camera, c.view(), box, 2 * PAD));
  });
  // what had the keyboard went with what was done: it goes on from the same one, or from what that hung on
  const held = useRef<{ el: Element; way: string[] } | null>(null);
  useLayoutEffect(() => {
    const h = held.current;
    if (!h || wants.current || document.activeElement !== document.body || (h.el.isConnected && !h.el.closest("[inert]"))) return;
    const id = [...(read ? [read] : []), ...h.way].find((k) => laid.at.has(k)) ?? HEART;
    held.current = null;
    focusOn(id);
  });
  const nudged = useRef<{ id: string; from: ReadonlyMap<string, Spot>; by: Spot } | null>(null);
  const nudgeDone = () => {
    const n = nudged.current;
    nudged.current = null;
    if (!n) return;
    theirs(n.id);
    const had = offOf(n.id);
    onMove(new Map([[n.id, { x: had.x + n.by.x, y: had.y + n.by.y }]]));
  };
  /** A card opened by a key may bring the map closer: where one stood is kept, as when it is pressed. */
  const opens = (does: () => unknown) => {
    if (!open) leaves();
    does();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    map.take();
    untouched.current = false;
    if (e.nativeEvent.isComposing || (e.target as Element).closest("input, textarea, [contenteditable]")) return;
    const used = () => {
      takes();
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === "Escape" && walking.which) {
      used();
      return endOf("");
    }
    if (e.key === "Escape" && open) {
      used();
      return leave();
    }
    // with nothing left to close it is the way back
    if (e.key === "Escape" && trail.length) {
      used();
      return backs.current();
    }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest("[data-panel], button")) return;
    // the keyboard comes to where one looks, before it does anything there
    if (away.current && !sees(stop) && !e.shiftKey && /^(Arrow.*|Enter| |F2|Insert)$/.test(e.key)) {
      const near = standAt(canvas.current!.camera(), { ...laid, at: new Map([...laid.at].filter(([id]) => sees(id))) });
      used();
      return near ? go(near.id) : undefined;
    }
    const twig = tree.twigs.get(stop)!;
    const arrow = { ArrowRight: 1, ArrowLeft: -1 }[e.key] as 1 | -1 | undefined;
    const across = arrow && ((flip ? -arrow : arrow) as 1 | -1);
    const down = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.shiftKey && (across || down)) {
      used();
      if (stop === HEART) return;
      const n = nudged.current?.id === stop ? nudged.current : { id: stop, from: map.standing(), by: { x: 0, y: 0 } };
      const mine = new Set(under(tree, stop));
      nudged.current = { ...n, from: new Map([...n.from].filter(([k]) => mine.has(k))), by: { x: n.by.x + (across ?? 0) * NUDGE, y: n.by.y + (down ?? 0) * NUDGE } };
      return map.pull(nudged.current.from, nudged.current.by);
    }
    if (across) {
      used();
      if (stop === HEART) {
        const to = tree.roots.find((id) => tree.twigs.get(id)!.side === across);
        return to && go(to);
      }
      if (across !== twig.side) return twig.up ? go(twig.up) : undefined;
      const kids = shown(tree, folds, stop);
      if (kids.length) return go(kids[0]!);
      if (!twig.kids.length) return;
      wants.current = twig.kids[0]!;
      return unfold(stop);
    }
    if (down) {
      used();
      if (!twig.up) return;
      const row = shown(tree, folds, twig.up).filter((id) => tree.twigs.get(id)!.side === twig.side).sort((a, b) => laid.at.get(a)!.y - laid.at.get(b)!.y);
      const to = row[row.indexOf(stop) + down];
      return to && go(to);
    }
    if (e.key === "Home") {
      used();
      go(HEART);
    } else if (e.key === "Enter") {
      used();
      does.current.press(stop);
    } else if (e.key === " ") {
      used();
      unfold(stop);
    } else if (e.key === "F2" && !twig.empty && (twig.kind === "one" || twig.kind === "sub" || (twig.kind === "area" && twig.sign?.how !== "comes"))) {
      used();
      opens(() => turnTo({ id: stop, as: "words" }));
    } else if (e.key === "Insert" && twig.kind !== "ask" && twig.kind !== "idea" && twig.sign?.how !== "comes") {
      used();
      opens(() => turnTo({ id: stop, as: "new" }));
    } else if ((e.code === "KeyR" || e.code === "KeyM") && !e.shiftKey && isDecision(stop)) {
      used();
      opens(() => (e.code === "KeyR" ? tie(stop) : choosesArea(stop)));
    } else if (e.code === "KeyO" && !e.shiftKey && stop !== HEART && isDeep(stop)) {
      used();
      props.onInto_?.(stop);
    } else if (e.key === "Backspace" && props.middle) {
      used();
      props.onInto_?.(props.above ?? null);
    } else if (e.key === "1") {
      used();
      sees_all();
    }
  };

  // ---------- drawn ----------
  const lit = useMemo(() => {
    // while another is chosen or asked about, all of them can be read
    if (!read || open?.as === "tie" || open?.as === "into") return null;
    const on = new Set([read, ...tree.ties.flatMap((x) => (x.from === read ? [x.to] : x.to === read ? [x.from] : []))]);
    for (const id of [...on]) for (const up of wayIn(tree, id)) on.add(up);
    for (const k of [...tree.twigs.get(read)!.kids, ...(stop_?.points ?? [])]) for (const up of wayIn(tree, k)) on.add(up);
    return on;
  }, [tree, read, stop_, open?.as]);
  const order = useMemo(() => under(tree, HEART), [tree]);
  const large = order.length > LARGE;
  const heart = laid.at.get(HEART);
  const content = (
    <div role="tree" aria-label={t("lab.map.list", { name: isolated(lab.name) })}>
      {heart && <i className="lm-mind-light" aria-hidden="true" style={{ left: 0, transform: `translate(${heart.x + heart.w / 2}px, ${heart.y + heart.h / 2}px) translate(-50%, -50%)` }} />}
      <svg className="lm-mind-lines" style={{ left: 0 }} aria-hidden="true">
        <path data-ties="" />
        {order.slice(1).map((id) => {
          const twig = tree.twigs.get(id)!;
          return laid.at.has(id) ? (
            <g key={id} data-branch={id} data-kind={twig.kind} data-draft={twig.draft || !!twig.sign || undefined} data-sign={twig.sign?.how} data-dim={(lit && !lit.has(id) && !spoken.has(id)) || (fits && !fits.has(id)) || undefined} data-lit={lit?.has(id) || undefined} data-loose={id === LAB_LOOSE || twig.up === LAB_LOOSE || undefined} data-area-hue={twig.kind === "ask" || twig.sign?.how === "comes" ? undefined : ""} style={{ "--lm-hue": twig.hue } as never}>
              <path data-part="strands" />
              <path data-part="halo" />
              <path data-part="lit" />
            </g>
          ) : null;
        })}
      </svg>
      {order.map((id) => {
        const twig = tree.twigs.get(id)!;
        // of a large design only what stands there is drawn, and what would come with one press
        if (large && !laid.at.has(id) && !(twig.up && laid.at.has(twig.up))) return null;
        return (
          <Twig
            key={id}
            twig={twig}
            size={(laid.at.get(id) ?? sizes.get(id))!}
            letters={letters}
            flip={flip}
            there={laid.at.has(id)}
            hidden={canFold(tree, id) ? hidden(tree, folds, id) : null}
            forks={shown(tree, folds, id).length > 0}
            rises={!!laid.roots.get(id)?.rise}
            level={wayIn(tree, id).length}
            stop={id === stop}
            dim={(!!lit && !lit.has(id) && !spoken.has(id)) || (!!fits && !fits.has(id) && id !== HEART)}
            open={id === read}
            moved={offs.has(id)}
            spoken={spoken.has(id)}
            fresh={news.unseen.has(id) || finding?.at === id}
            hand={hand}
            may
            deep={laid.at.has(id) && isDeep(id)}
            note={noteOf(id)}
          />
        );
      })}
      <Mounted onMount={map.put} />
    </div>
  );
  const taken = useCallback((a: CanvasApi | null) => {
    canvas.current = a;
    setReady(!!a);
  }, []);
  useEffect(() => {
    api?.(ready ? { ...canvas.current!, goTo } : null);
    return () => api?.(null);
  }, [api, ready, goTo]);
  return (
    <div ref={root} className="lm-mind" style={{ "--lm-mind-most": most === null ? undefined : `${most}px` } as CSSProperties} data-drafts={drafts || undefined} onPointerDownCapture={touched} onWheelCapture={touched} onClickCapture={(e) => (e.target as Element).closest("button") && takes()} onInputCapture={takes}>
      <Canvas
        ref={taken}
        label={lab.name}
        bounds={boundsOf(laid.at.values())}
        insets={free}
        flip={flip}
        world={() => content}
        calm={calm}
        wheel="zoom"
        stop={false}
        onGrab={grab}
        onTwice={(at, e) => {
          const r = root.current!.getBoundingClientRect();
          jotAt(e.clientX - r.x, e.clientY - r.y, { x: at.x, y: at.y - JOTS / 2 });
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => e.key === "Shift" && nudgeDone()}
        onBlur={nudgeDone}
        onFocus={(e) => {
          const on = (e.target as Element).closest<HTMLElement>("[data-twig]")?.dataset.twig;
          held.current = on && tree.twigs.has(on) ? { el: e.target, way: wayIn(tree, on) } : null;
          const id = (e.target as Element).closest('[role="treeitem"]')?.closest<HTMLElement>("[data-twig]")?.dataset.twig;
          if (!id) return;
          setCursor(id);
          away.current = false;
        }}
      >
        {ready && (
          <>
            {props.small ? props.small(smallAt(insets, flip)) : <Small root={root} canvas={canvas} insets={insets} tree={tree} standing={map.standing} watch={map.watch} flip={flip} />}
            <Lit root={root} canvas={canvas} tree={tree} ids={spoken} standing={map.standing} watch={map.watch} />
            <Bars
              canvas={canvas}
              insets={insets}
              depth={worn(folds)}
              onDepth={deep}
              onWhole={sees_all}
              onBack={trail.length ? backs.current : null}
              onFind={find}
              onWrite={() => jotAt(null, 0, null)}
              steps={steps}
              flip={flip}
            />
            {jot && (
              <div className="lm-mind-jot" data-panel="" style={jot.x === null ? { insetBlockEnd: insets.bottom + TAKEN.bottom, left: insets.left, right: insets.right } : { left: Math.max(insets.left + PAD, Math.min(flip ? jot.x - NOTE : jot.x, root.current!.clientWidth - insets.right - NOTE - PAD)), top: Math.max(free.top, Math.min(jot.y, root.current!.clientHeight - free.bottom - JOT)) }}>
                <Pen old={false} label={t("lab.write.open")} apart={false} typed={typed} refused={refused} nib={nib} onKeep={keep} onLeave={ends} />
              </div>
            )}
            {finding && <Finder insets={insets} typed={finding.typed} count={hits.length} nth={finding.at ? hits.indexOf(finding.at) + 1 : 0} onType={(typed) => setFinding({ ...finding, typed, at: null })} onStep={step} onLeave={() => found(false)} onStay={() => found(true)} />}
            <Said insets={insets} words={bottom} nth={places && !stop_ && !ended && (offers || (did && !does_.length)) ? t("lab.says.place", { nth: places.at + 1, n: places.of.length }) : undefined} acts={bottomActs} turns={stop_ ? [] : turns} after={!does_.length && !!ended} idle={!!finding} onGo={(id) => goSee([id])} onHold={onHold} />
          </>
        )}
      </Canvas>
      <p className="lm-lab-sr" role="status">
        {madeWords.length ? t("lab.says.heard.made", { names: andList(madeWords.map(isolated)) }) : ""}
      </p>
    </div>
  );
}
