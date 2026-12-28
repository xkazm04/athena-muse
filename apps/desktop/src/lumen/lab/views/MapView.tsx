// The map of a design: its name in the middle, its areas around it, and on each what hangs there, a decision behind the
// one it rests on. One line runs from the middle to every decision, so a branch is as thick as there is much in it.
// This file only holds what the person does there; the rest is in the `map*` files beside it: what is on the map
// (mapScene), where (mapPlan, mapCrown), its lines (mapLines), how it moves (mapMotion), what each word says (mapShow).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import type { Lab } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { t } from "../../locale/t";
import { areaOf, ideaOf, marksOf, nameOf, pointOf } from "../model";
import { memberOf, nearest, useRoving } from "../roving";
import { doingWords } from "../words";
import { measureIn } from "../text";
import { reads } from "./before";
import { move, saysMore, takeAreaOut, takeOut, tie as tieTo, untie, wordsOf } from "./hand";
import { COUNT, DO, FIND, HEARD, KEYS, LOOK, PEN, SAY, TIES } from "./map.words";
import { useCarry } from "./mapCarry";
import { Finder, type Find } from "./mapFind";
import { Ink, WEIGHTS, weightOf, type Meant } from "./mapCrown";
import { besides, unders, type Dropped } from "./mapHand";
import { heartOf, type Faces } from "./mapHeart";
import { heirs, keep, keptOf, roomOf, stoodIn, type Kept } from "./mapKeep";
import { strandsOf, threadsOf } from "./mapLines";
import { chosen, counted, readWith, waitsFor } from "./mapMeant";
import { KINDS, Plate, Rest, type Act, type Chip, type Lights, type PlateProps } from "./mapMiddle";
import { Mover } from "./mapMotion";
import { strideOf } from "./mapPaint";
import { FAR, REST, anchorOf, heldAt, showAt, stepped, toSee, within, type Near } from "./mapNear";
import { PenLine } from "./mapPen";
import { clearing, planOf, roomy, stoodOf, withPlaces, type P, type Plan, type Stood } from "./mapPlan";
import type { Homes } from "./mapRing";
import { LOOSE, allLight, ghostsOf, insideOf, leaning, lightsOf, tiersOf, wholeOf, wouldLight, type Scene, type Seen } from "./mapScene";
import { dressOf, shownOf, signed, spotsOf } from "./mapShow";
import { useColours } from "./mapTints";
import { LISTS, tieBetween, tiesOf, waitingOf } from "./mapWaits";
import { Word } from "./mapWord";
import { nameFor, useSends, useWriting } from "./mapWrite";
import { WHY, titleOf } from "./names.words";
import { follow } from "./reach";
import type { ViewProps } from "./types";
import { wouldOf } from "./would";
import "./map.css";

const NOBODY: ReadonlySet<string> = new Set();
/** Ms the focus rests on a word before it is read in the middle, and after which a word that was left goes dark. */
const RESTS = 140;
const LEAVES = 60;
/** Ms the pointer rests on an area before the ring says what that is. */
const GLANCE = 170;
/** Ms the keys stay on a word before what it is tied to comes out from behind a number: who only passes moves nothing. */
const STAYS = 700;
/** Px her panel takes, with the gap before it, until the page says how many. The map is laid out for the room beside it, open or not, and moves over as a whole when it goes;
 *  only where that would leave too little does it take all there is. */
const BESIDE = 386;
const ENOUGH = 760;
/** Px of height from which on the largest names say how many rest on them: in less, the line is worth more to a name. */
const NOTES = 560;
/** Px of a plate that has more to say than one decision: what another one said before and says now. */
const BROAD = 420;
/** Ms in which what has come under a pointer that rests takes no press: it was meant for what stood there before. */
const SETTLES = 700;
/** Px of the field in the ring: a name that is reworded there, or a thought that has no place on the map. */
const RINGED = 220;
/** The key of a new thought. A capital F is a letter: whoever begins one with it only types. */
const isF = (e: { key: string; shiftKey: boolean }): boolean => e.key.toLowerCase() === "f" && !e.shiftKey;
/** Keys that go on, or do nothing by themselves. */
const PASSES = /^(Arrow|Home|End|Page|Shift|Control|Alt|Meta|Tab)/;
/** It is part of the design. What was taken out has a name still, and is not. */
const isIn = (lab: Lab, id: string): boolean => !!(pointOf(lab, id) ?? areaOf(lab, id) ?? ideaOf(lab, id));
/** What is pressed there, by its name: the same button on another card is another one. */
const spotOf = (el: Element): string => el.closest<HTMLElement>("[data-rove]")?.dataset.rove ?? `${el.closest(".lm-map-plate")?.getAttribute("aria-label") ?? ""}:${el.closest("button")?.textContent ?? ""}`;
/** Ms of a change of the map, and of one turn of the wheel. */
const MOVES = 460;
const TURNS = 130;
/** Ms after which the keys do not go to a word any more that has not come. */
const WAITS = 1500;
/** What the focus goes to once it is there: a word by its id, or one of these. */
const PLATE = "=plate";
const FINDS = "=find";
const MIDDLE = "=middle";

/** What the person is asked, or told, about one decision: whether it goes, what it rests on, where it moves, that it is
 *  gone and what rested on it. */
type Asking = { do: "drop"; id: string } | { do: "tie" | "move"; id: string; no?: string } | { do: "gone"; of: string; name: string; ids: readonly string[]; step: string };
/** What rested on something that is gone, looked at one after the other. `done`: what was decided about already. */
interface Walk {
  /** What is gone, by its id and its name. */
  of: string;
  gone: string;
  ids: readonly string[];
  /** How many of them it was said there are; the others wait since something was reworded on the way. */
  first: number;
  i: number;
  done: readonly string[];
  /** What needed another look before all this, for something else. */
  before: ReadonlySet<string>;
}

export function MapView(props: ViewProps) {
  const { lab, reach, marks, ask, again, room, floor, turn, docked, under, waits, drafts, back, pointed, picked, onPoint, onPick, onOpen, onChange, onUndo, onKeep, onIdea, onAbout, onHolds, onList, was: words_ } = props;
  const host = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const colours = useColours(probe);
  const send = useSends(waits, onChange);
  const { pen, mine, brief, alias, trouble, begin, reword, type, typeMore, done, leave, pour } = useWriting(lab, send);

  // ---------- where the person stands ----------
  const [into, setInto] = useState("");
  const area = into ? (areaOf(lab, into) ?? null) : null;
  const at = area ? into : "";
  const [near, setNear] = useState<Near>(REST);
  const [shut, setShut] = useState(NOBODY);
  const [asked_, setAsking] = useState<Asking | null>(null);
  /** The step a card tells of. Once the design has come that has it as the last one, the card is over with the next design
   *  that has another: it was taken back, or something was done since. So its button takes back that step or none. */
  const met = useRef<string | null>(null);
  const step_ = asked_?.do === "gone" ? asked_.step : null;
  if (step_ && lab.last?.id === step_) met.current = step_;
  const past = !!step_ && met.current === step_ && lab.last?.id !== step_;
  // and what is asked about something is over when that is gone
  const asking = asked_ && !past && (asked_.do === "gone" || isIn(lab, asked_.id)) ? asked_ : null;
  /** The one of the names found that Enter would take. */
  const [found, setFound] = useState<string | null>(null);
  const [walk, setWalk] = useState<Walk | null>(null);
  const [kind, setKind] = useState<Lights | null>(null);
  /** The drafts were put out, whatever still points at their number. */
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!drafts) setQuiet(false);
  }, [drafts]);
  /** The tie of the picked one that is read, by going through them. */
  const [tied, setTied] = useState<{ how: "on" | "by"; i: number } | null>(null);
  const aim = useRef<string | null>(null);
  const [, turned] = useState(0);
  /** The focus goes there as soon as it is drawn. */
  const aimAt = useCallback((id: string | null) => {
    aim.current = id;
    turned((n) => n + 1);
  }, []);
  const restsOn = useRef(0);
  const leaves = useRef(0);
  /** Nothing is pointed at any more, nor about to be read: the whole map stands in its ordinary light. */
  const calms = useCallback(() => {
    clearTimeout(restsOn.current);
    clearTimeout(leaves.current);
    onPoint(null);
  }, [onPoint]);

  // ---------- what is on the map ----------
  const [faces, setFaces] = useState<Faces | null>(null);
  const ink = faces?.ink ?? null;
  useLayoutEffect(() => {
    if (!host.current) return;
    const css = getComputedStyle(host.current);
    const own = (name: string) => css.getPropertyValue(name).trim();
    const stage = host.current.closest(".lm-lab");
    setBeside(((parseFloat(own("--lm-lab-dock")) || 0) + (stage ? parseFloat(getComputedStyle(stage).columnGap) || 0 : 0)) || BESIDE);
    setFaces({ ink: new Ink(measureIn(css.fontFamily)), head: new Ink(measureIn(own("--lm-heading") || css.fontFamily)), weight: Number(own("--lm-heading-weight")) || 500, floor });
  }, [turn, floor]);
  const tiers = useMemo(() => tiersOf(reach.weight), [reach]);
  const lean = useMemo(() => leaning(lab), [lab]);
  // what waits and what is new, whatever is pointed at
  const calm = useMemo(() => marksOf(lab, { asking: ask?.touches ?? null, fresh: lab.last?.changed ?? null }), [lab, ask]);
  const offers = useMemo(() => (ask?.options ?? []).map((o) => wouldOf(lab, reach, o.changes)), [lab, reach, ask]);
  const idea = picked ? ideaOf(lab, picked) : undefined;
  const taking = useMemo(() => (idea ? wouldOf(lab, reach, idea.changes) : null), [lab, reach, idea]);
  /** What is reworded, by the name it will have. */
  const short = pen?.of ? nameFor(pen.value, !!areaOf(lab, pen.of)) : "";
  const words = useMemo(() => (pen?.of ? { id: pen.of, name: short } : null), [pen?.of, short]);
  const [full, height] = [room?.width ?? 0, room?.height ?? 0];
  const [beside_, setBeside] = useState(BESIDE);
  const width = docked || full - beside_ < ENOUGH ? full : full - beside_;
  const sceneOf = useCallback(
    (mine: Seen["mine"], words: Seen["words"]): Scene => {
      const seen: Seen = { notes: height >= NOTES, reach, marks: calm, tiers, shut, mine, words, loose: t("lab.ideas"), first: ask?.ask ?? null };
      const choices = taking ? [...offers, taking] : offers;
      return at ? insideOf(lab, at, seen, choices) : wholeOf(lab, seen, choices);
    },
    [lab, reach, calm, tiers, shut, ask, offers, taking, at, height],
  );
  const still = useMemo(() => sceneOf(brief, words), [sceneOf, brief, words]);
  /** With all of a long sentence, while it is being written. */
  const long = !!pen && nameFor(pen.value, pen.of ? !!areaOf(lab, pen.of) : !pen.seat).endsWith("…");
  const whole = useMemo(() => (long ? sceneOf(mine, pen?.of ? { id: pen.of, name: pen.value } : null) : null), [long, sceneOf, mine, pen?.of, pen?.value]);

  // ---------- where it stands ----------
  /** By what is in the middle: how it stood there. `ask`: the question that has places kept there; `shown`: the map while
   *  one of its answers was pointed at, so that what comes of it comes where it was shown. */
  const memory = useRef<{ space: string; homes: Record<string, Homes>; stood: Record<string, Kept["stood"]>; rev: number | null; ask: string | null; shown: { at: string; rev: number; stood: Stood } | null; first: boolean } | null>(null);
  if (memory.current?.space !== lab.space_id) {
    const { homes, stood, rev } = keptOf(lab.space_id);
    memory.current = { space: lab.space_id, homes: { "": homes }, stood: { "": stood }, rev, ask: ask?.id ?? null, shown: null, first: true };
  }
  const here = roomOf(width, height);
  const asked = ask?.id ?? null;
  const { homes, was } = useMemo(() => {
    const m = memory.current!;
    const had = m.stood[at]?.[here] ?? null;
    const shown = m.shown && m.shown.at === at && m.shown.rev !== lab.rev ? m.shown.stood : null;
    return heirs(still, m.homes[at] ?? {}, had && withPlaces(had, shown), alias, m.ask !== asked);
  }, [still, at, alias, here, asked, lab.rev]);
  const waits_ = useMemo(() => waitsFor(lab, { marks: calm, again, hold: pen?.of ? [pen.of] : [], hand: alias.keys(), tiers }), [lab, calm, again, alias, tiers, pen?.of]);
  const rest = useMemo(() => {
    const m = memory.current!;
    return ink && width && height ? planOf(still, ink, { width, height, floor, homes, was, show: showAt(1, !!at), meant: waits_, opened: m.first && m.rev !== lab.rev }) : null;
  }, [still, ink, width, height, floor, homes, was, at, waits_, lab.rev]);
  useLayoutEffect(() => {
    if (!rest) return;
    const m = memory.current!;
    const [had, stood] = [m.stood[at]?.[here], stoodOf(rest)];
    // between an answer and what comes of it, the place kept for that is not given away
    const gives = had && m.rev === lab.rev && had.order.some((id) => id.startsWith("new:") && !(id in stood.hubs));
    if (!gives) {
      m.homes[at] = { ...Object.fromEntries(Object.entries(m.homes[at] ?? {}).filter(([id]) => !id.startsWith("new:"))), ...homes };
      m.stood[at] = stoodIn(m.stood[at] ?? {}, here, stood);
      m.ask = asked;
    }
    if (m.shown && m.shown.rev !== lab.rev) m.shown = null;
    m.rev = lab.rev;
    m.first = false;
    if (!at) keep(m.space, { homes: m.homes[""]!, stood: m.stood[""]!, rev: lab.rev });
  }, [rest, at, here, homes, asked, lab.rev]);

  /** The map with all of it; and whether it has room enough there. Where it has not it is written in the ring to its end,
   *  and only its short name stands on the map. */
  const wrote = useMemo(() => (whole && rest && ink ? planOf(whole, ink, { width, height, floor, homes, was: stoodOf(rest), show: showAt(1, !!at), meant: waits_, only: true, like: at ? rest : null }) : null), [whole, waits_, rest, ink, width, height, floor, homes, at]);
  const ringed = useRef<string | null>(null);
  if (pen && rest && near.z <= 1 && !roomy(wrote ?? rest, pen.of ?? pen.id)) ringed.current = pen.id;
  const cramped = !!pen && near.z <= 1 && ringed.current === pen.id;
  const scene = whole && !cramped ? whole : still;

  // ---------- what a choice would do, and what is lit ----------
  const dropped = asking?.do === "drop" ? asking.id : null;
  const falling = useMemo(() => (dropped ? wouldOf(lab, reach, [areaOf(lab, dropped) ? takeAreaOut(dropped) : takeOut(dropped)]) : null), [lab, reach, dropped]);
  const would = falling ?? props.would ?? taking;
  const ghosts = useMemo(() => ghostsOf(lab, scene, would), [lab, scene, would]);
  // ---------- what came without being asked for, and what an answer took out ----------
  const heard = useRef<{ space: string; rev: number; own: string | null; ids: ReadonlySet<string>; came: readonly string[]; went: readonly string[] } | null>(null);
  const news = useMemo(() => {
    const had = heard.current?.space === lab.space_id ? heard.current : null;
    if (had?.rev === lab.rev) return had;
    const last = lab.last;
    const own = last?.id ?? null;
    const ids = new Set([...lab.points, ...lab.ideas].map((x) => x.id));
    // what is new while the person took no step came by itself; their next step ends the news
    const same = !!had && had.own === own;
    const came = same ? [...had.came, ...[...ids].filter((id) => !had.ids.has(id))].filter((id) => ids.has(id)) : [];
    const went = same ? had.went : had && (last?.source === "answer" || last?.source === "words") ? last.changed.filter((c) => c.what === "out" && had.ids.has(c.id)).map((c) => c.id) : [];
    return (heard.current = { space: lab.space_id, rev: lab.rev, own, ids, came, went });
  }, [lab]);
  const waiting = useMemo(() => waitingOf(lab, reach, again, at), [lab, reach, again, at]);
  const own = picked && pointOf(lab, picked);
  const tieOf = useCallback((id: string | null) => (own && id && id !== own.id ? tieBetween(lab, own.id, id) : null), [lab, own]);
  const looked = pointed && !tieOf(pointed) ? pointed : (picked ?? pointed);
  /** All that a number stands for, while it is pointed at. */
  const those = drafts && !quiet ? waiting.draft : kind === "came" ? news.came : kind ? waiting[kind] : null;
  const chooses = asking?.do === "tie" || asking?.do === "move";
  const lit = useMemo(() => {
    // any of them may be the one that is chosen
    if (chooses) return null;
    if (would) return wouldLight(scene, would, reach);
    if (those) return allLight(scene, those);
    return looked ? lightsOf(lab, reach, scene, looked) : null;
  }, [chooses, scene, would, reach, those, looked, lab]);

  // ---------- what is asked about stands there by its name, for as long as it is ----------
  const slow = useRef(false);
  const [named, setNamed] = useState<string | null>(null);
  useEffect(() => {
    if (!picked) return setNamed(null);
    const wait = window.setTimeout(() => setNamed(picked), slow.current ? STAYS : 0);
    return () => clearTimeout(wait);
  }, [picked]);
  const asks = useMemo<Meant | null>(() => {
    if (would) return chosen(waits_, would, ghosts);
    if (those) return counted(waits_, those);
    const lights = named && pointOf(lab, named) ? lightsOf(lab, reach, scene, named) : null;
    return lights ? readWith(waits_, named!, lights) : null;
  }, [would, ghosts, those, named, waits_, lab, reach, scene]);
  const told = useMemo(() => (asks && rest && ink ? planOf(scene, ink, { width, height, floor, homes, was: stoodOf(rest), show: showAt(1, !!at), meant: asks, only: true, like: at ? rest : null }) : cramped ? rest : (wrote ?? rest)), [asks, cramped, wrote, rest, scene, ink, width, height, floor, homes, at]);
  useLayoutEffect(() => {
    if (told && would && !falling) memory.current!.shown = { at, rev: lab.rev, stood: stoodOf(told) };
  }, [told, would, falling, at, lab.rev]);
  const nearer = useMemo(() => {
    const known = new Map<number, Plan>();
    return (z: number): Plan | null => {
      if (z === 1 || !rest || !ink) return told;
      let one = known.get(z);
      if (!one) known.set(z, (one = planOf(scene, ink, { width: width * Math.max(1, z), height: height * Math.max(1, z), floor, homes, show: showAt(z, !!at), meant: asks ?? waits_, like: rest })));
      return one;
    };
  }, [rest, told, asks, waits_, scene, ink, width, height, floor, homes, at]);
  const plan = nearer(near.z);
  const near_ = useRef({ plan, near });
  near_.current = { plan, near };

  // ---------- by hand ----------
  const drop = useCallback((d: Dropped) => void (d.changes.length && send(() => d.changes)), [send]);
  const { carried, label, dragged, on: carries } = useCarry(host, lab, near_, drop, (to) => pan(to));
  const pan = (to: Near) => {
    turns.current = 0;
    setNear(within(to, { width, height }));
  };

  // ---------- drawn ----------
  const mover = useRef<Mover | null>(null);
  // whoever takes a picture of it waits until it stands still
  mover.current ??= new Mover(colours.tints, motionStilled, (moves) => host.current?.toggleAttribute("data-moves", moves));
  const put = useCallback((id: string, el: HTMLElement | null) => mover.current!.put(id, el), []);
  const onCanvas = useCallback((el: HTMLCanvasElement | null) => mover.current!.on(el), []);
  const onMiddle = useCallback((el: HTMLElement | null) => mover.current!.putMiddle(el), []);
  const lines = useMemo(() => {
    if (!plan) return null;
    const strands = strandsOf(plan);
    return { strands, threads: threadsOf(scene, strands, plan.lens), spots: spotsOf(plan), lens: plan.lens };
  }, [plan, scene]);
  const dress = useMemo(() => (lines ? dressOf(scene, lines.strands, { would, ghosts, marks, again, lit }, colours.of) : new Map()), [lines, scene, would, ghosts, marks, again, lit, colours]);
  const beads = useMemo(() => new Map((plan?.limbs ?? []).map((l) => {
    const limb = scene.limbs.find((x) => x.id === l.id)!;
    return [l.id, { at: l.hub, tint: colours.of(limb.hue), draft: limb.draft, empty: !!limb.empty }] as const;
  })), [plan, scene, colours]);
  /** Ms of the next move; null is a change of the map itself. */
  const turns = useRef<number | null>(null);
  const opened = useRef(false);
  const dressed = useRef(dress);
  dressed.current = dress;
  useLayoutEffect(() => {
    if (!lines || !host.current) return;
    const tempo = parseFloat(getComputedStyle(host.current).getPropertyValue("--lm-tempo")) || 1;
    mover.current!.resize(width, height, window.devicePixelRatio || 1);
    mover.current!.show({ ...lines, dress: dressed.current, beads, corner: { x: near.x, y: near.y } }, { ms: (turns.current ?? MOVES) * tempo, alias, open: !opened.current });
    turns.current = null;
    opened.current = true;
  }, [lines, beads, near.x, near.y, width, height, alias]);
  // from near, the place that is written in comes into sight
  const writesAt = pen ? (pen.of ?? pen.id) : null;
  useLayoutEffect(() => {
    const spot = writesAt && near.z > 1 ? lines?.spots.get(writesAt) : null;
    if (!spot) return;
    const [w, h] = [170, 60];
    const to = toSee(near, { x: spot.dir === 1 ? spot.x : spot.x - w, y: spot.y, w, h }, { width, height });
    if (to.x === near.x && to.y === near.y) return;
    turns.current = TURNS;
    setNear(to);
  }, [writesAt, lines]); // eslint-disable-line react-hooks/exhaustive-deps -- as it opens or moves; what the person turns to since is theirs
  useLayoutEffect(() => mover.current!.dress(dress), [dress]);
  useLayoutEffect(() => mover.current!.light(lit), [lit]);
  useEffect(() => () => mover.current?.stop(), []);

  const may = useMemo(() => {
    const own = offers.flatMap((w) => [...w.outs, ...w.changes.keys(), ...w.moves.keys()]);
    return own.length || offers.some((w) => w.adds.length || w.areas.length || w.clashes.length) ? new Set(own) : null;
  }, [offers]);
  const shown = useMemo(
    () => (plan ? shownOf(scene, plan, { lab, marks, offered: !!props.would, may, again, would, ghosts, lit, picked, area: !would && !at && pointed && areaOf(lab, pointed) ? pointed : null, leaning: lean, over: carried?.dropped.on ?? found ?? (tied && own ? tiesOf(reach, own.id)[tied.how][tied.i] ?? null : null), floor }) : []),
    [scene, plan, lab, marks, props.would, may, again, would, ghosts, lit, picked, at, pointed, lean, carried, found, tied, own, reach, floor],
  );
  useLayoutEffect(() => mover.current!.signs(signed(scene, shown)), [scene, shown]);
  const ids = useMemo(() => shown.filter((s) => s.kind !== "group" && !s.ghost && !s.bud).map((s) => s.id), [shown]);
  const { tab, onKeyDown: walks, onFocus: stands, put: stand } = useRoving(host, ids);

  // ---------- picking, stepping in and out ----------
  /** Makes sure that something is on the map, whatever is folded there. */
  const bring = useCallback(
    (id: string) => {
      const p = pointOf(lab, id);
      setShut((s) => {
        const open = [...s].filter((x) => x !== p?.area && !(p && s.has(x) && follow([x], reach.by).includes(id)));
        return open.length === s.size ? s : new Set(open);
      });
    },
    [lab, reach],
  );
  const pick = useCallback(
    (id: string | null) => {
      setAsking(null);
      setTied(null);
      slow.current = false;
      if (id) bring(id);
      onPick(id);
    },
    [bring, onPick],
  );
  const step = useCallback(
    (to: string, focus?: string) => {
      setNear(REST);
      setInto(to);
      setAsking(null);
      setTied(null);
      setWalk(null);
      onPoint(null);
      aim.current = focus ?? null;
      if (to && picked && pointOf(lab, picked)?.area !== to) onPick(null);
    },
    [lab, picked, onPoint, onPick],
  );
  /** To a decision wherever it is: into its area when another one is in the middle. */
  const goTo = useCallback(
    (id: string) => {
      const home = pointOf(lab, id)?.area;
      if (at && home && home !== at) step(home, id);
      pick(id);
      aim.current = id;
    },
    [lab, at, step, pick],
  );

  // ---------- what rested on something that is gone, one after the other ----------
  /** Whose mark was seen since: the marks come a moment after the change that makes them. */
  const marked = useRef(new Set<string>());
  /** Those of a walk that nothing was decided about: every one it was said about, a draft too. */
  const open = useCallback((w: Walk) => w.ids.filter((id) => pointOf(lab, id) && !w.done.includes(id) && (again.has(id) || marks.drafts.has(id) || !marked.current.has(id))), [lab, again, marks.drafts]);
  const go = useCallback(
    (w: Walk | null) => {
      setWalk(w);
      pick(w ? w.ids[w.i]! : null);
      aim.current = w ? PLATE : MIDDLE;
    },
    [pick],
  );
  /** The next one it comes to; -1 after the last. */
  const after = useCallback((w: Walk) => {
    const left = new Set(open(w));
    return w.ids.findIndex((id, i) => i > w.i && left.has(id));
  }, [open]);
  /** On to the next one; `did`: something was decided about this one. */
  const onward = useCallback(
    (w: Walk, did = false) => {
      const now = did ? { ...w, done: [...w.done, w.ids[w.i]!] } : w;
      const next = after(now);
      go(next < 0 ? null : { ...now, i: next });
    },
    [after, go],
  );
  // what was reworded there needs no other look, and what rests on it does: the walk goes on to that
  useEffect(() => {
    if (!walk) return;
    // what was gone is back, and with it all that needed another look for it
    if (isIn(lab, walk.of)) {
      const keys = hasKeys();
      setWalk(null);
      pick(null);
      calms();
      closed.current = walk.of;
      return keys ? aimAt(walk.of) : undefined;
    }
    for (const id of walk.ids) if (again.has(id)) marked.current.add(id);
    const id = walk.ids[walk.i]!;
    const more = [...again].filter(([x, why]) => !walk.ids.includes(x) && !walk.before.has(x) && why.some((y) => walk.ids.includes(y))).map(([x]) => x);
    const now = more.length ? { ...walk, ids: [...walk.ids, ...more] } : walk;
    if (!open(now).includes(id)) onward(now);
    else if (picked !== id && !asking) setWalk(null);
    else if (now !== walk) setWalk(now);
  }, [open, again, walk, picked, asking, onward, lab, pick, aimAt, calms]);

  // ---------- taking out ----------
  const carriedBy = useCallback((id: string) => (areaOf(lab, id) ? lab.points.filter((p) => p.area === id).length : (reach.by.get(id)?.length ?? 0)), [lab, reach]);
  const away = useCallback(
    (id: string, sure = false) => {
      if (ideaOf(lab, id)) return onIdea(id, false);
      if (!sure && carriedBy(id) && !(asking?.do === "drop" && asking.id === id)) {
        if (picked !== id) pick(id);
        return setAsking({ do: "drop", id });
      }
      const name = nameOf(lab, id) ?? "";
      const change = areaOf(lab, id) ? takeAreaOut(id) : takeOut(id);
      // the same that it was said would need another look
      const rested = wouldOf(lab, reach, [change]).again;
      // the keyboard goes on from the one after it
      const i = ids.indexOf(id);
      const next = ids[i + 1] ?? ids[i - 1] ?? null;
      const keys = !!host.current?.contains(document.activeElement);
      void send(() => [change]).then((round) => {
        if (!round) return;
        onPick(null);
        setAsking(rested.length ? { do: "gone", of: id, name, ids: rested, step: round.id } : null);
        if (keys) aimAt(rested.length ? PLATE : next);
      });
    },
    [lab, reach, asking, picked, ids, carriedBy, pick, send, onIdea, onPick, aimAt],
  );
  // a card that is over goes: the keys, when they were on it, go to the name it told of, which is there again
  useEffect(() => {
    if (!past) return;
    setAsking(null);
    calms();
    if (asked_?.do !== "gone" || !hasKeys()) return;
    const back = isIn(lab, asked_.of) ? asked_.of : null;
    closed.current = back;
    aimAt(back ?? MIDDLE);
  }, [past, asked_, lab, aimAt, calms]);
  /** Asks which one it rests on, or which area it goes to: any of them can be pressed then. */
  const choose = (how: "tie" | "move", id: string) => {
    if (picked !== id) pick(id);
    setAsking({ do: how, id });
    aimAt(FINDS);
  };
  const moveNow = (id: string, to: string | undefined) => {
    if (!to) return;
    if (pointOf(lab, id)?.area === to) return setAsking({ do: "move", id, no: SAY.isThere });
    setAsking(null);
    void send(() => [move(id, to)]);
    aim.current = walk ? PLATE : id;
  };
  const tieNow = useCallback(
    (from: string, on: string) => {
      const no = from === on ? SAY.itself : lab.links.some((l) => (l.point === from && l.on === on) || (l.point === on && l.on === from)) ? SAY.tied : null;
      if (no) return setAsking({ do: "tie", id: from, no });
      setAsking(null);
      void send(() => [tieTo(from, on)]);
      aim.current = walk ? PLATE : from;
    },
    [lab, send, walk],
  );

  // ---------- writing ----------
  const write = useCallback(
    (how: "beside" | "under", id: string, first = "") => {
      setAsking(null);
      setTied(null);
      if (areaOf(lab, id)) return begin(how === "beside" && !first && !at ? null : { area: id, up: null, group: null }, first);
      const seat = how === "under" ? unders(lab, id) : besides(lab, id);
      if (seat) begin(seat, first);
    },
    [lab, at, begin],
  );
  /** A thought without a place: it goes to an area of its own, to be sorted later. */
  const throwIn = useCallback((first = "") => begin({ area: LOOSE, up: null, group: null }, first), [begin]);
  /** The writing is over: the keys stand on what was written, and the map in its ordinary light. A card whose name was
   *  reworded is there again, and so is the one of a walk. */
  const ends = useCallback(
    (to: string | null) => {
      if (!to) return;
      if (!walk && picked !== pen?.of) pick(null);
      calms();
      closed.current = to;
      aimAt(to === at ? MIDDLE : to);
    },
    [aimAt, at, calms, pick, picked, pen?.of, walk],
  );
  /** Where the caret stands, by the pen: the field may be drawn anew at another place. */
  const caret = useRef<{ of: string; at: readonly [number, number] } | null>(null);
  const penLine = (of: string, room: number, weight: number, high?: number) =>
    pen && (pen.of ?? pen.id) === of ? <PenLine key={pen.id} value={pen.value} onValue={type} more={pen.more} onMore={typeMore} onDone={(how, left) => {
      const to = done(how, pen.id);
      if (!left) ends(to);
    }} onLeave={() => ends(leave())} onLines={pour} renames={!!pen.of} area={pen.of ? !!areaOf(lab, pen.of) : !pen.seat} trouble={trouble} caret={caret.current?.of === pen.id ? caret.current.at : null} onCaret={(at) => void (caret.current = { of: pen.id, at })} room={room} high={high} weight={weight} /> : undefined;
  /** Ends the writing as Escape does in the field: what is written is put down, and what is there already is let go. */
  const finish = () => ends(pen?.value.trim() && !trouble ? done("end") : leave());
  const field = () => host.current?.querySelector<HTMLElement>(".lm-map-pen textarea") ?? null;
  /** A thought where the person is: beside what they stand on or read, in the area they are in, or without a place. */
  const think = (of: string | null) => {
    if (of && areaOf(lab, of)) return write("under", of);
    if (of && pointOf(lab, of)) return write("beside", of);
    setAsking(null);
    return at ? begin({ area: at, up: null, group: null }) : throwIn();
  };

  // ---------- the pointer ----------
  const last = useRef<P | null>(null);
  /** It stands where it stood; so it does when it has not moved since the map is there. */
  const rested = (e: PointerEvent) => !last.current || (e.clientX === last.current.x && e.clientY === last.current.y);
  const look = useCallback(
    (id: string | null) => {
      clearTimeout(leaves.current);
      if (id) return onPoint(id);
      leaves.current = window.setTimeout(() => onPoint(null), LEAVES);
    },
    [onPoint],
  );
  useEffect(() => () => clearTimeout(leaves.current), []);
  const onPointerOver = (e: PointerEvent) => {
    // what moves under a pointer that stands still is not pointed at
    if (rested(e) || carried) return;
    look((e.target as HTMLElement).closest<HTMLElement>("[data-of]")?.dataset.of ?? null);
  };
  /** What the pointer was on when it last moved, and when something changed since. */
  const rests = useRef({ on: "", since: 0 });
  /** What changes now does so by a key: whoever presses one sees what comes of it, and means what they press next. */
  const byKey = useRef(false);
  const comesOver = (e: PointerEvent) => {
    if (last.current && rested(e)) return;
    last.current = { x: e.clientX, y: e.clientY };
    const on = e.target as Element;
    if (spotOf(on) === rests.current.on) return;
    rests.current.on = spotOf(on);
    // what came while the pointer stood still is pointed at from now on
    const [of, lights] = [on.closest<HTMLElement>("[data-of]")?.dataset.of, on.closest<HTMLElement>(".lm-map-chip[data-kind]")?.dataset.kind];
    if (carried) return;
    if (of) look(of);
    else if (lights) setKind(lights as Lights);
  };
  /** A number in the ring lights what it stands for, where the pointer has come to it and not the number to the pointer. */
  const kindOver = (lights: Lights | null, e?: PointerEvent) => {
    if (lights && placed.current) return;
    if (!lights || !e || !rested(e)) setKind(lights);
  };
  const early = (e: MouseEvent) => {
    const on = e.target as Element;
    // the keys press nothing they are not on, and "Next" keeps its place
    if (e.detail === 0 || on.closest("[data-next]") || spotOf(on) === rests.current.on || performance.now() - rests.current.since > SETTLES) return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** Something was still being written as the button went down, though the keys were elsewhere. */
  const stuck = useRef(false);
  const onClick = (e: MouseEvent) => {
    if (dragged.current) return;
    const on = e.target as HTMLElement;
    if (pen && stuck.current && !on.closest(".lm-map-pen")) finish();
    if (on.closest(".lm-map-middle, .lm-map-pen, .lm-map-bead")) return;
    const word = on.closest<HTMLElement>("[data-rove]");
    if (!word) {
      setWalk(null);
      setQuiet(true);
      return pick(null);
    }
    const [id, of] = [word.dataset.rove!, word.dataset.of!];
    if (chosenAt(id, of)) return;
    if (id.startsWith("more:")) return listMore(of);
    if (areaOf(lab, of)) return at ? undefined : step(of);
    setWalk(null);
    pick(of);
  };
  /** A press on a word while something is to be chosen. */
  const chosenAt = (id: string, of: string): boolean => {
    if (asking?.do !== "tie" && asking?.do !== "move") return false;
    if (asking.do === "move") moveNow(asking.id, areaOf(lab, of)?.id ?? pointOf(lab, of)?.area);
    else if (pointOf(lab, of) && !id.startsWith("more:")) tieNow(asking.id, of);
    return true;
  };
  /** All that is folded on a branch, by name. */
  const listMore = (limb: string) => {
    const twigs = new Map(scene.limbs.find((l) => l.id === limb)?.twigs.map((x) => [x.id, x]));
    const ids = (near_.current.plan?.limbs.find((l) => l.id === limb)?.hidden ?? []).filter((x) => !twigs.get(x)?.bud).map((x) => twigs.get(x)?.of ?? x);
    onList({ title: COUNT.moreIn(ids.length, scene.limbs.find((l) => l.id === limb)?.name ?? ""), ids: [...new Set(ids)] });
  };
  const onDoubleClick = (e: MouseEvent) => {
    const on = e.target as HTMLElement;
    if (on.closest(".lm-map-middle, .lm-map-pen, .lm-map-bead") || !plan) return;
    const word = on.closest<HTMLElement>("[data-rove]");
    if (word) {
      const { rove, of } = word.dataset;
      if (rove !== of) return goTo(of!);
      const p = pointOf(lab, of!);
      return p ? rewords(p.id) : undefined;
    }
    const box = host.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left + near.x, e.clientY - box.top + near.y];
    const limb = plan.limbs.find(({ cell: c }) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
    if (at) return begin({ area: at, up: null, group: null });
    begin(limb && areaOf(lab, limb.id) ? { area: limb.id, up: null, group: null } : null);
  };

  // ---------- nearer and farther ----------
  const zoom = useCallback(
    (to: number, spot: P) => {
      const { plan: from, near: n } = near_.current;
      const next = nearer(to);
      if (!from || !next || to === n.z) return;
      turns.current = TURNS;
      setNear(to < 1 ? FAR : to === 1 ? REST : heldAt(next, to, anchorOf(from, n, spot), spot, { width, height }));
    },
    [nearer, width, height],
  );
  const wheel = useRef({ sum: 0, x: 0, y: 0, frame: 0, spot: { x: 0, y: 0 } });
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const w = wheel.current;
    const on = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scroll]")?.matches("[data-cut]")) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? 16 : 1;
      const box = el.getBoundingClientRect();
      w.spot = { x: e.clientX - box.left, y: e.clientY - box.top };
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey)) {
        w.x += (e.deltaX || e.deltaY) * px;
      } else w.sum += e.deltaY * px * (e.ctrlKey ? 6 : 1);
      w.frame ||= requestAnimationFrame(() => {
        w.frame = 0;
        const { near: n } = near_.current;
        if (w.sum) zoom(stepped(n.z, w.sum), w.spot);
        else if (w.x && n.z > 1) {
          turns.current = 0;
          setNear(within({ ...n, x: n.x + w.x }, { width, height }));
        }
        w.sum = w.x = 0;
      });
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => {
      el.removeEventListener("wheel", on);
      cancelAnimationFrame(w.frame);
      w.frame = 0;
    };
  }, [zoom, width, height]);

  // ---------- the focus ----------
  const onFocus = (e: FocusEvent) => {
    stands(e);
    had.current = e.target as HTMLElement;
    const word = (e.target as HTMLElement).closest<HTMLElement>("[data-rove]");
    clearTimeout(restsOn.current);
    if (!word || !word.matches(":focus-visible")) return;
    const [id, of] = [word.dataset.rove!, word.dataset.of!];
    // its card was just closed: the keys stand on it, and the map is in its ordinary light until they go on
    const again_ = closed.current === of || (!!closed.current && closed.current === alias.get(of));
    closed.current = null;
    if (again_) return;
    onPoint(of);
    if (plan && near.z > 1) {
      const spot = lines!.spots.get(id);
      if (spot) {
        const w = word.offsetWidth;
        const to = toSee(near, { x: spot.dir === 1 ? spot.x : spot.x - w, y: spot.y, w, h: word.offsetHeight }, { width, height });
        if (to.x !== near.x || to.y !== near.y) {
          turns.current = TURNS;
          setNear(to);
        }
      }
    }
    if (chooses || walk) return;
    restsOn.current = window.setTimeout(() => {
      pick(id.startsWith("more:") ? null : of);
      slow.current = true;
    }, RESTS);
  };
  useEffect(() => () => clearTimeout(restsOn.current), []);
  /** The keys are being put somewhere: nobody went there, so nothing lights up for it. */
  const placed = useRef(false);
  const puts = (el: HTMLElement) => {
    placed.current = true;
    el.focus({ preventScroll: true });
    placed.current = false;
  };
  // whoever writes keeps the keys: a field that is drawn anew elsewhere has them back, and nothing else gets them meanwhile
  useEffect(() => {
    if (!pen) return;
    aim.current = null;
    if (!under && (!document.activeElement || document.activeElement === document.body)) field()?.focus({ preventScroll: true });
  });
  /** What the keys are to go to and has not come: it is not waited for long, or they would jump there from anywhere. */
  const sought = useRef<{ to: string; since: number } | null>(null);
  useEffect(() => {
    const to = aim.current;
    const el = host.current;
    if (!to || !el || under) return;
    const real = [...alias].find(([, mine]) => mine === to)?.[0] ?? to;
    // on a plate the keys are on the coloured button, and where none is they are on the plate itself
    const found = to === PLATE ? el.querySelector<HTMLElement>(".lm-map-plate__acts > [data-first]") ?? el.querySelector<HTMLElement>(".lm-map-plate") : to === FINDS ? el.querySelector<HTMLElement>(".lm-map-find input") : to === MIDDLE ? el.querySelector<HTMLElement>(".lm-map-middle button") ?? el : memberOf(el, real);
    if (!found) {
      if (sought.current?.to !== to) sought.current = { to, since: performance.now() };
      else if (performance.now() - sought.current.since > WAITS) aim.current = null;
      return;
    }
    aim.current = sought.current = null;
    puts(found);
  });
  // what had the focus is gone with a change: the keys go on from the middle
  const had = useRef<HTMLElement | null>(null);
  /** The keys are on the map, or were until what they stood on went with this change. */
  const hasKeys = () => !!had.current && (!document.activeElement || document.activeElement === document.body || !!host.current?.contains(document.activeElement));
  useEffect(() => {
    const el = host.current;
    if (!had.current || had.current.isConnected || under || !el) return;
    had.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    puts(el.querySelector<HTMLElement>(".lm-map-plate__acts > [data-first]") ?? el.querySelector<HTMLElement>(".lm-map-middle button") ?? el);
  });
  const onBlur = (e: FocusEvent) => {
    look(null);
    const on = e.target as HTMLElement;
    // gone elsewhere, and not out of the page
    window.setTimeout(() => had.current === on && on.isConnected && !host.current?.contains(document.activeElement) && (had.current = null));
  };
  // a page closed over it: the focus stands where the person left it
  const wasUnder = useRef(under);
  useEffect(() => {
    if (wasUnder.current && !under && back.current) {
      stand(back.current);
      (memberOf(host.current, back.current) ?? host.current?.querySelector<HTMLElement>('[data-rove][tabindex="0"]'))?.focus({ preventScroll: true });
    }
    wasUnder.current = under;
  }, [under, back, stand]);
  useLayoutEffect(() => {
    host.current?.toggleAttribute("inert", under);
  }, [under]);

  // ---------- the keys ----------
  /** The word a plate was closed from: it is stood on again, and neither lit nor read again at once. */
  const closed = useRef<string | null>(null);
  const [began, setBegan] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const close = useCallback(() => {
    setWalk(null);
    setBegan(false);
    const word = picked ? memberOf(host.current, picked) : null;
    closed.current = word ? picked : null;
    if (picked && host.current?.contains(document.activeElement)) aim.current = word ? picked : MIDDLE;
    calms();
    pick(null);
  }, [pick, picked, calms]);
  const onKeyDown = (e: KeyboardEvent) => {
    setKeyed(true);
    byKey.current = true;
    // whoever does something with a name does not only pass it, and its card would come over what they asked for
    if (!PASSES.test(e.key)) clearTimeout(restsOn.current);
    const on = e.target as HTMLElement;
    const word = on.closest<HTMLElement>("[data-rove]");
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z") {
      stop();
      return onUndo();
    }
    if (pen && !on.closest(".lm-map-pen") && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // something is being written, and the keys are elsewhere: what ends it there ends it here, and a letter goes into it
      if (e.key === "Escape") return stop(), finish();
      if (e.key === "Enter") return stop(), ends(done(pen.of ? "end" : "next", pen.id));
      if (e.key.length === 1) {
        const to = field();
        if (to) return to.focus({ preventScroll: true });
        return stop(), type(pen.value + e.key);
      }
    }
    if (e.key === "Escape") {
      if (asking) {
        stop();
        const { id } = asking as { id?: string };
        if (asking.do === "gone") pick(null);
        else setAsking(null);
        aimAt(walk ? PLATE : id && nameOf(lab, id) ? id : MIDDLE);
      } else if (picked || walk || began) {
        stop();
        close();
      } else if (drafts && !quiet) {
        stop();
        setQuiet(true);
      } else if (near.z !== 1) {
        stop();
        zoom(1, { x: width / 2, y: height / 2 });
      } else if (at) {
        stop();
        closed.current = at;
        step("", at);
      }
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // F is the key of a new thought here as in the other view, and no letter of it
    const thinks = isF(e);
    const spot = word ? { x: (mover.current!.spot(word.dataset.rove!)?.x ?? width / 2), y: mover.current!.spot(word.dataset.rove!)?.y ?? height / 2 } : { x: width / 2, y: height / 2 };
    if (e.key === "+" || e.key === "=" || e.key === "-" || (e.key === "0" && !word)) {
      stop();
      return zoom(e.key === "0" ? 1 : stepped(near.z, e.key === "-" ? 260 : -260), spot);
    }
    if (!word) {
      // from the middle an arrow goes to the nearest word on that side
      const way = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as const)[e.key];
      if (way && on.closest(".lm-map-middle, .lm-map") && !on.closest("textarea")) {
        const all = [...host.current!.querySelectorAll<HTMLElement>("[data-rove]")];
        const c = near_.current.plan!.lens;
        const box = host.current!.getBoundingClientRect();
        const [x, y] = [box.left + c.x - near.x, box.top + c.y - near.y];
        stop();
        return all[nearest({ left: x - 20, right: x + 20, top: y - 20, bottom: y + 20 }, all.map((el) => el.getBoundingClientRect()), way)]?.focus();
      }
      if (picked && (e.key === "Delete" || e.key === "F2")) {
        stop();
        return e.key === "F2" ? rewords(picked) : away(picked);
      }
      if ((e.key === "Insert" || thinks) && !asking) {
        stop();
        return e.shiftKey ? begin(null) : think(picked);
      }
      // a letter from the middle is a thought that has no place yet
      if (e.key.length === 1 && e.key !== " " && !e.nativeEvent.isComposing && !picked && !asking) {
        stop();
        return at ? begin({ area: at, up: null, group: null }, e.key) : throwIn(e.key);
      }
      return;
    }
    const [id, of] = [word.dataset.rove!, word.dataset.of!];
    const isArea = !!areaOf(lab, of);
    if (e.key === "Enter") {
      stop();
      if (chosenAt(id, of)) return;
      if (id.startsWith("more:")) return listMore(of);
      if (id !== of) return goTo(of);
      if (e.shiftKey && !isArea) return onOpen(of);
      // into its card, and no more than that: nothing is made or settled by it
      if (!asking && picked !== of) pick(of);
      return aimAt(PLATE);
    }
    if (e.key === "Insert" || thinks) {
      stop();
      // beside a decision, or in an area; with Shift it is an area
      return e.shiftKey ? begin(null) : isArea || id === of ? think(of) : undefined;
    }
    if (e.key === "F2") {
      stop();
      return rewords(of);
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      stop();
      return id === of ? away(of) : undefined;
    }
    if (e.key === " ") {
      stop();
      return fold(of);
    }
    if (e.key.length === 1 && !e.nativeEvent.isComposing && id === of) {
      stop();
      return write("beside", of, e.key);
    }
    walks(e);
  };
  // the key of a new thought works from beside the map as well, but not while somebody types
  const keyF = useRef<() => void>(() => {});
  keyF.current = () => {
    byKey.current = true;
    think(picked);
  };
  const takesF = !under && !pen && !asking;
  useEffect(() => {
    if (!takesF) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (!isF(e) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || host.current?.contains(on) || on.isContentEditable || on.matches?.("input, textarea, select")) return;
      e.preventDefault();
      keyF.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [takesF]);
  const rewords = (id: string) => {
    const name = nameOf(lab, id);
    const p = pointOf(lab, id);
    // a name that is only the short form of a sentence is reworded with all of it; what says more has a field of its own
    if (p) reword(id, wordsOf(p), saysMore(p) ? p.text : undefined);
    else if (name && !ideaOf(lab, id)) reword(id, name);
  };
  const fold = (id: string) =>
    setShut((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // ---------- what is read in the middle ----------
  const chips = useMemo<Chip[]>(
    () => [
      ...(news.came.length ? [{ id: "came", kind: "came" as const, words: SAY.cameIn(news.came.filter((id) => pointOf(lab, id)).length, news.came.filter((id) => ideaOf(lab, id)).length), short: SAY.cameShort(news.came.length), do: () => onList({ title: SAY.cameShort(news.came.length), ids: news.came }) }] : []),
      ...(news.went.length && !area ? [{ id: "went", words: SAY.went(news.went.map((id) => words_?.get(id)?.name ?? lab.out.find((o) => o.id === id)?.name ?? "")), short: SAY.wentShort(news.went.length) }] : []),
      ...KINDS.flatMap((k): Chip[] => {
        const ids = waiting[k];
        const n = ids.length;
        return n ? [{ id: k, kind: k, words: COUNT[k](n), short: k === "again" || k === "alone" || k === "clash" ? COUNT.short[k](n) : undefined, sign: k !== "alone", do: () => onList(at ? { title: titleOf(LISTS[k], n), ids } : LISTS[k]) }] : [];
      }),
      ...(area || waiting.clash.length || lab.points.length < 2 ? [] : [{ id: "calm", words: SAY.noClash }]),
      ...(area ? [{ id: "reword", words: DO.reword, do: () => reword(area.id, area.name) }, { id: "out", words: DO.out, do: () => away(area.id) }] : []),
    ],
    [waiting, at, area, lab, news, words_, onList, reword, away],
  );
  const adds = useMemo<Chip>(() => ({ id: "add", words: DO.add, short: DO.addShort, do: () => (at ? begin({ area: at, up: null, group: null }) : throwIn()) }), [at, begin, throwIn]);
  // ---------- an area that is pointed at for a moment says in the ring what it is ----------
  const over = !would && !picked && !carried && !pen && !those && pointed && (pointOf(lab, pointed) || (!at && areaOf(lab, pointed))) ? pointed : null;
  const [glanced, setGlanced] = useState<string | null>(null);
  useEffect(() => {
    if (!over) return setGlanced(null);
    const wait = window.setTimeout(() => setGlanced(over), GLANCE);
    return () => clearTimeout(wait);
  }, [over]);
  const glance = useMemo(() => {
    if (!glanced || glanced !== over || !faces || !rest) return null;
    const p = pointOf(lab, glanced);
    if (p) {
      const [on, by] = [reach.on.get(p.id)?.length ?? 0, reach.by.get(p.id)?.length ?? 0];
      const says: Chip[] = [{ id: "by", mark: "by", sign: !!by, plain: true, words: TIES.by(by, (reach.weight.get(p.id) ?? by) - by) }, { id: "on", mark: "on", sign: !!on, plain: true, words: TIES.on(on) }].map((c) => (c.sign ? c : { ...c, mark: undefined })) as Chip[];
      return { name: p.name, hue: areaOf(lab, p.area)?.hue ?? null, says, count: null, heart: heartOf({ name: p.name, pieces: says, count: null, over: false }, rest.lens, faces) };
    }
    const a = areaOf(lab, glanced)!;
    const n = (row: ReadonlyMap<string, number> | undefined) => [...(row?.values() ?? [])].reduce((x, y) => x + y, 0);
    const on = n(lean.rests.get(a.id));
    const by = [...lean.rests.values()].reduce((sum, row) => sum + (row.get(a.id) ?? 0), 0);
    const says: Chip[] = [...(on ? [{ id: "on", mark: "on" as const, sign: true, plain: true, words: SAY.leansOn(on) }] : []), ...(by ? [{ id: "by", mark: "by" as const, sign: true, plain: true, words: SAY.carries(by) }] : []), { id: "in", plain: true, words: SAY.stepIn }];
    const count = COUNT.points(lab.points.filter((p) => p.area === a.id).length);
    return { name: a.name, hue: a.hue, says, count, heart: heartOf({ name: a.name, pieces: says, count, over: false }, rest.lens, faces) };
  }, [glanced, over, lab, faces, rest, lean, reach]);
  // ---------- while the person writes, the ring says where it goes and what the keys do ----------
  const writes = useMemo(() => {
    if (!pen || !faces || !rest) return null;
    const to = mine.find((m) => m.id === pen.id)?.area ?? "";
    const home = areaOf(lab, pen.of ?? to);
    const name = pen.of ? (nameOf(lab, pen.of) ?? "") : (home?.name ?? (to === LOOSE ? SAY.loose : mine.find((m) => m.id === to)?.name || SAY.opens));
    const rests = pen.seat?.up ? (nameOf(lab, pen.seat.up) ?? mine.find((m) => m.id === pen.seat!.up)?.name) : null;
    const says: Chip[] = [...(rests ? [SAY.willRest(rests)] : []), ...(pen.more !== undefined ? PEN.both : pen.of ? PEN.renames : PEN.keys)].map((words, i) => ({ id: String(i), plain: true, words }));
    return { name, hue: home?.hue ?? null, says, heart: heartOf({ name, pieces: says, count: null, over: false }, rest.lens, faces) };
  }, [pen, mine, faces, rest, lab]);
  // ---------- while an answer is pointed at, the ring says what it would do, with the signs the map has for it ----------
  const answers = useMemo(() => {
    const w = !asking && !pen ? props.would : null;
    if (!w || !faces || !rest) return null;
    const one = (id: string, n: number, words: (n: number) => string, mark?: Chip["mark"]): Chip[] => (n ? [{ id, words: words(n), mark, sign: !!mark }] : []);
    const says = [
      ...one("against", new Set(w.clashes.flatMap((c) => [c.a, c.b]).filter((id) => pointOf(lab, id) && !w.changes.has(id) && !w.outs.has(id))).size, SAY.against, "clash"),
      ...one("comes", w.adds.length, SAY.comes),
      ...one("opens", w.areas.length, SAY.opensArea),
      ...one("changes", w.changes.size, SAY.changes, "change"),
      ...one("moves", w.moves.size, SAY.moves, "move"),
      ...one("goes", w.outs.size, SAY.goes, "out"),
      ...one("shaken", w.again.length, SAY.shaken, "again"),
      ...one("behind", w.further.length, (n) => SAY.behind(n, w.again.length + n)),
    ];
    if (!says.length) says.push(...one("ties", w.links.length, SAY.ties), ...one("unties", w.unlinks.length, SAY.unties), ...(w.none ? [{ id: "same", plain: true, words: SAY.same }] : []));
    if (!says.length) return null;
    return { says, heart: heartOf({ name: SAY.answer, pieces: says, count: null, over: false }, rest.lens, faces) };
  }, [asking, pen, props.would, faces, rest, lab]);
  const begins = !lab.areas.length;
  const points = at ? lab.points.filter((p) => p.area === at).length : lab.points.length;
  const count = !begins ? COUNT.points(points) : lab.doing.length && !lab.asks.length ? doingWords(lab, lab.doing[0]!) : null;
  const heart = useMemo(
    () => (faces && rest ? heartOf({ name: area?.name ?? (begins ? lab.sentence : lab.name), pieces: chips, count, side: adds, over: !!area, sentence: begins }, rest.lens, faces) : null),
    [faces, rest, area, begins, lab.sentence, lab.name, count, chips, adds],
  );
  const size = useMemo(() => (rest ? clearing(rest, { w: 380, h: Math.min(380, height * 0.62) }) : { w: 320, h: 260 }), [rest, height]);
  // one that is looked at in a walk is as wide as the one before it
  const walks_ = useRef(size);
  if (!walk) walks_.current = size;
  /** What can be chosen from, the likeliest first: its own area, and there what most rests on. */
  const finds = useMemo<Find[]>(() => {
    const id = asking?.do === "tie" || asking?.do === "move" ? asking.id : null;
    const p = id ? pointOf(lab, id) : undefined;
    if (!p) return [];
    if (asking!.do === "move") return lab.areas.filter((a) => a.id !== p.area).map((a) => ({ id: a.id, name: a.name, of: "", hue: a.hue }));
    const tied = new Set([p.id, ...(reach.on.get(p.id) ?? []), ...(reach.by.get(p.id) ?? [])]);
    const near = (x: { id: string; area: string }) => (x.area === p.area ? 1e6 : 0) + (reach.weight.get(x.id) ?? 0);
    return lab.points.filter((x) => !tied.has(x.id)).sort((a, b) => near(b) - near(a)).map((x) => ({ id: x.id, name: x.name, of: areaOf(lab, x.area)?.name ?? "", hue: areaOf(lab, x.area)?.hue ?? null }));
  }, [asking, lab, reach]);
  const plate = plateOf();
  useLayoutEffect(() => {
    if (!byKey.current) rests.current.since = performance.now();
    byKey.current = false;
  }, [lines, plate?.name, asking]);
  useLayoutEffect(() => mover.current!.opened(!!plate), [!!plate]); // eslint-disable-line react-hooks/exhaustive-deps -- open or not

  function plateOf(): Omit<PlateProps, "room"> | null {
    if (began && !picked && !asking && !pen) return { hue: null, over: [SAY.began], name: lab.name, text: lab.sentence, acts: [], onClose: close };
    if (asking?.do === "gone")
      return { hue: null, over: [], name: asking.name, struck: true, why: SAY.gone(asking.ids.length), acts: [asking.ids.length ? { words: DO.look, first: true, do: () => (marked.current.clear(), go({ of: asking.of, gone: asking.name, ids: asking.ids, first: asking.ids.length, i: 0, done: [], before: new Set(again.keys()) })) } : { words: DO.done, first: true, do: close }, ...(lab.last?.id === asking.step ? [{ words: DO.undo, do: () => (setAsking(null), onUndo()) }] : [])], onClose: close };
    const id = asking?.id ?? picked;
    if (!id || (pen && !asking)) return null;
    const nth = walk && walk.ids.length > 1 ? [walk.i < walk.first && walk.ids.length > walk.first ? SAY.nthSince(walk.i + 1, walk.first, walk.ids.length - walk.first) : SAY.nth(walk.i + 1, walk.ids.length)] : [];
    // the coloured one is where the keys are, and all it does is to show more
    const all_: Act = { words: DO.read, first: !walk, do: () => onOpen(id) };
    const next: Act[] = walk ? [{ words: after(walk) < 0 ? DO.done : DO.later, next: true, first: true, do: () => onward(walk) }] : [];
    const i = ideaOf(lab, id);
    const against = taking?.clashes.flatMap((c) => [c.a, c.b]).flatMap((x) => pointOf(lab, x)?.name ?? []) ?? [];
    if (i) return { hue: null, over: [SAY.idea, ...nth], name: i.name, text: i.text, why: against.length ? WHY.against([...new Set(against)]) : null, tone: against.length ? "bad" : null, acts: [all_, { words: DO.take, do: () => onIdea(i.id, true) }, { words: DO.no, do: () => onIdea(i.id, false) }, ...next, { words: DO.ask, do: () => onAbout(i.id) }], onClose: close, steady: !!walk };
    const a = areaOf(lab, id);
    const p = pointOf(lab, id);
    if (asking?.do === "drop" && falling) {
      const all = lab.points.length - falling.outs.size;
      return { hue: a?.hue ?? areaOf(lab, p?.area ?? "")?.hue ?? null, over: [SAY.drop], name: a?.name ?? p?.name ?? "", struck: true, why: [a ? SAY.dropArea(falling.outs.size) : "", SAY.falls(falling.again.length, falling.further.length, all)].filter(Boolean).join(" "), tone: falling.again.length ? "warn" : null, acts: [{ words: DO.yes, key: KEYS.out, first: true, do: () => away(id, true) }, { words: DO.stay, do: () => setAsking(null) }], onClose: () => setAsking(null) };
    }
    if (a) {
      if (at) return null;
      const inIt = lab.points.filter((x) => x.area === a.id);
      const open = inIt.filter((x) => x.state === "draft").length;
      return { hue: a.hue, over: [SAY.area(inIt.length)], name: a.name, text: a.about === a.name ? null : a.about, acts: [{ words: DO.goIn, key: KEYS.into, first: true, do: () => step(a.id, MIDDLE) }, ...(open ? [{ words: DO.keepAll(open), do: () => onKeep([a.id], true) }] : []), { words: DO.add, key: KEYS.add, do: () => write("under", a.id) }, { words: DO.reword, key: KEYS.reword, do: () => rewords(a.id) }, { words: DO.out, key: KEYS.out, do: () => away(a.id) }], onClose: close };
    }
    if (!p) return null;
    const home = areaOf(lab, p.area);
    const draft = p.state === "draft";
    const base = { hue: home?.hue ?? null, over: [home?.name ?? "", ...(draft ? [SAY.draft] : []), ...nth], name: p.name, onClose: close, steady: !!walk };
    if (asking?.do === "tie" || asking?.do === "move") return { ...base, steady: false, why: asking.no ?? (asking.do === "tie" ? SAY.tieTo : SAY.moveTo), tone: asking.no ? "bad" : null, find: <Finder key={asking.do} all={finds} label={FIND[asking.do]} most={Math.max(3, Math.min(asking.do === "move" ? 12 : 7, Math.floor((size.h - 176) / 24)))} onOver={setFound} onPick={(x) => (asking.do === "tie" ? tieNow(p.id, x) : moveNow(p.id, x))} onLeave={() => (setAsking(null), aimAt(PLATE))} />, acts: [{ words: DO.leaveOff, do: () => (setAsking(null), aimAt(PLATE)) }] };
    // ---------- why it is tied to what is pointed at, or to the one gone to ----------
    const all = tiesOf(reach, p.id);
    const read = tieOf(pointed) ?? (tied ? tieBetween(lab, p.id, all[tied.how][tied.i] ?? "") : null) ?? tieBetween(lab, p.id, marks.clash.get(p.id)?.[0] ?? "");
    const going = tied && !tieOf(pointed) ? all[tied.how][tied.i] : undefined;
    const decided = (act: () => void) => {
      act();
      if (walk) onward(walk, true);
    };
    const through = (how: "on" | "by") => setTied((x) => (x?.how === how ? (x.i + 1 < all[how].length ? { how, i: x.i + 1 } : null) : { how, i: 0 }));
    const changed = again.get(p.id);
    // one cause, by its name and with what became of it; what else there is stands on its list
    const causes = [...new Set([...(walk && (changed?.includes(walk.of) || !changed) ? [walk.of] : []), ...(changed ?? [])])];
    const [cause] = causes;
    const named_ = cause ? (nameOf(lab, cause) ?? words_?.get(cause)?.name ?? (cause === walk?.of ? walk.gone : "")) : "";
    const why = !cause ? null : pointOf(lab, cause) ? WHY.changed([named_]) : WHY.gone([named_]);
    const others = causes.length > 1 ? { words: SAY.others(causes.length - 1), do: () => onList({ title: SAY.causes(causes.length), ids: causes }) } : null;
    const became = cause ? reads(words_?.get(cause), pointOf(lab, cause) ?? null) : null;
    const acts: Act[] = going
      ? [{ words: DO.goThere, first: true, do: () => goTo(going) }, { words: DO.untie, do: () => (setTied(null), void send(() => [tied!.how === "on" ? untie(p.id, going) : untie(going, p.id)])) }]
      : [
          all_,
          ...(draft ? [{ words: DO.keep, do: () => decided(() => onKeep([p.id], true)) }, { words: DO.leave, do: () => decided(() => onKeep([p.id], false)) }] : changed ? [{ words: DO.holds, do: () => decided(() => onHolds([p.id])) }] : []),
          { words: DO.reword, key: KEYS.reword, do: () => rewords(p.id) },
          ...(lab.areas.length > 1 ? [{ words: DO.move, do: () => choose("move", p.id) }] : []),
          ...(draft ? [] : [{ words: DO.out, key: KEYS.out, do: () => away(p.id) }]),
          { words: DO.tie, do: () => choose("tie", p.id) },
          ...(walk ? [] : [{ words: DO.under, do: () => write("under", p.id) }]),
          { words: DO.ask, do: () => onAbout(p.id) },
          ...next,
        ];
    const named = (how: "on" | "by") => (all[how].length === 1 ? (nameOf(lab, all[how][0]!) ?? undefined) : undefined);
    // inside its area its words stand beside its name: here is what it is tied to, and why
    const beside = !!at && shown.some((s) => s.of === p.id && s.text);
    const links = beside && !read ? (["on", "by"] as const).flatMap((how) => all[how].slice(0, 2).flatMap((x) => tieBetween(lab, p.id, x) ?? [])).map((x) => ({ ...x, name: nameOf(lab, x.id) ?? "" })) : undefined;
    return { ...base, why, others, reads: became, tone: why ? "warn" : null, text: p.text === p.name || beside ? null : p.text, links, tie: read && { ...read, name: nameOf(lab, read.id) ?? "", nth: tied && going ? SAY.nth(tied.i + 1, all[tied.how].length) : undefined }, ties: { on: all.on.length, by: all.by.length, far: (reach.weight.get(p.id) ?? all.by.length) - all.by.length, onOne: named("on"), byOne: (reach.weight.get(p.id) ?? 0) === 1 ? named("by") : undefined }, onTies: through, acts };
  }

  // the name of what is in the middle is reworded there; and a field that has no place on the map, or too small a one,
  // stands there too
  const nowhere = pen && (cramped || !shown.some((s) => s.id === (pen.of ?? pen.id))) ? (pen.of ?? pen.id) : null;
  const ringPen = nowhere ? penLine(nowhere, RINGED, nowhere === area?.id ? WEIGHTS.limb : WEIGHTS.twig[0], Math.round((rest?.lens.ry ?? 90) * 0.8)) : undefined;
  return (
    <div
      ref={host}
      className="lm-map"
      dir="ltr"
      role="group"
      tabIndex={-1}
      aria-label={t("lab.canvas", { name: area?.name ?? lab.name, areas: t("lab.areas", { n: lab.areas.length }), points: t("lab.points", { n: points }) })}
      aria-describedby="lm-map-help"
      data-lit={lit ? "" : undefined}
      data-falls={would ? "" : undefined}
      data-in={at || undefined}
      data-near={near.z > 1 ? "" : undefined}
      data-moves=""
      data-ties={chooses ? asking?.do : undefined}
      data-keys={keyed ? "" : undefined}
      data-carries={carried ? "" : undefined}
      style={{ insetInline: `${Math.round((full - width) / 2)}px`, "--lm-map-rx": `${plan?.lens.rx ?? 150}px`, ...(lit ? { "--lm-map-stride": `${strideOf(lit).toFixed(3)}s` } : {}) } as CSSProperties}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerOver={onPointerOver}
      onPointerLeave={() => look(null)}
      onClickCapture={early}
      onDoubleClickCapture={early}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onPointerDownCapture={() => {
        stuck.current = !!pen && !document.activeElement?.closest(".lm-map-pen");
        byKey.current = false;
      }}
      onPointerDown={(e) => {
        comesOver(e);
        carries.onPointerDown(e);
      }}
      onPointerMove={(e) => {
        comesOver(e);
        carries.onPointerMove(e);
      }}
      onPointerUp={(e) => {
        carries.onPointerUp(e);
        // the hints for the keys go once the press is over: going with it, they moved the button away from under it
        requestAnimationFrame(() => setKeyed(false));
      }}
      onPointerCancel={carries.onPointerCancel}
    >
      <p id="lm-map-help" hidden>
        {HEARD.help}
      </p>
      <div ref={probe} className="lm-map-probe" data-hue="" aria-hidden="true" />
      <canvas ref={onCanvas} className="lm-map-lines" aria-hidden="true" />
      {shown.map((s) => (
        <Word key={alias.get(s.id) ?? s.id} {...s} tab={s.kind === "group" || s.ghost || s.bud ? undefined : tab(s.id)} pen={s.id === nowhere ? undefined : penLine(s.id, s.room, s.kind === "limb" || s.kind === "root" ? WEIGHTS.limb : weightOf({ tier: s.tier ?? 0, bears: s.bears }), s.high)} put={put} />
      ))}
      {!at && plan
        ? plan.limbs.flatMap((l) => {
            const of = areaOf(lab, l.id);
            return of && scene.limbs.find((x) => x.id === l.id)?.twigs.length ? <Bead key={`bead:${l.id}`} id={`bead:${l.id}`} at={l.hub} near={near} shut={shut.has(l.id)} name={of.name} onFold={() => fold(l.id)} /> : [];
          })
        : null}
      <div ref={onMiddle} className="lm-map-middle">
        {answers ? (
          <Rest key="answer" name={SAY.answer} heart={answers.heart} hue={null} count={null} chips={answers.says} over={null} onKind={kindOver} onBack={() => {}} pen={null} begins={false} />
        ) : plate ? (
          <Plate key={plate.steady ? "walk" : (picked ?? "asked")} {...plate} room={{ ...(plate.steady ? walks_.current : size), ...(plate.steady || plate.reads ? { w: Math.max(size.w, Math.min(BROAD, Math.round(width / 2))) } : {}), most: Math.round(height * 0.84) }} />
        ) : writes ? (
          <Rest key="writes" name={writes.name} heart={writes.heart} hue={writes.hue} count={null} chips={writes.says} over={null} onKind={kindOver} onBack={() => {}} pen={ringPen} begins={false} />
        ) : glance ? (
          <Rest key="glance" name={glance.name} heart={glance.heart} hue={glance.hue} count={glance.count} chips={glance.says} over={null} onKind={kindOver} onBack={() => {}} pen={null} begins={false} />
        ) : heart ? (
          <Rest name={area?.name ?? (begins ? lab.sentence : lab.name)} heart={heart} hue={area?.hue ?? null} count={count} chips={chips} side={adds} over={area ? lab.name : null} onKind={kindOver} onBack={() => step("")} onName={!area && !begins && lab.sentence ? () => (setBegan(true), aimAt(PLATE)) : undefined} pen={null} begins={begins} />
        ) : null}
      </div>
      {carried ? (
        <div ref={label} className="lm-map-carried" aria-hidden="true">
          <b dir="auto">{nameOf(lab, carried.id)}</b>
          <span data-does={carried.dropped.changes.length ? "" : undefined}>{carried.dropped.words}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Where a branch begins: folds it and opens it again. The keyboard has Space for it. */
function Bead({ id, at, near, shut, name, onFold }: { id: string; at: P; near: Near; shut: boolean; name: string; onFold: () => void }) {
  return <button key={id} type="button" className="lm-map-bead" tabIndex={-1} aria-expanded={!shut} aria-label={shut ? LOOK.unfold(name) : LOOK.fold(name)} style={{ transform: `translate(${Math.round(at.x - near.x)}px, ${Math.round(at.y - near.y)}px)` }} onClick={onFold} />;
}
