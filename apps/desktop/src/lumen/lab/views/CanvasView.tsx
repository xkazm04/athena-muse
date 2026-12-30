// The design as a mind map, inside the lab: how it was left, and what the person does there as changes of it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LAB_LOOSE, type Lab, type LabChange, type LabOfferPart } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { canAhead, fold, home, keepSides, move as moved, settle, tidyUp, useGround, type Offs, type Sides } from "../ground";
import { t } from "../../locale/t";
import { DOCK } from "../LabStage";
import { aboveOf } from "../above/design";
import { onlyHits } from "../above/impact";
import { MiniRing } from "../above/Ring";
import { useStanding } from "../above/standing";
import { atDepth, type Folds } from "../mind/folds";
import { insideOf, inward, seatOf, standsAt, type Inside } from "../mind/inside";
import { MindMap, type Seek } from "../mind/MindMap";
import type { Tied } from "../mind/Note";
import { HEART, emptyOf } from "../mind/tree";
import { useWalking, walk } from "../mind/walk";
import { useAttention } from "./attention";
import { show } from "./Switch";
import { AREA_NAME, addArea, addPoint, kept, move, reword, rewordArea, takeOut, tie } from "./hand";
import { reachOf } from "./reach";
import type { ViewProps } from "./types";
import { apart, wouldOf } from "./would";
import "./canvasView.css";

/** What lies over the canvas, in px: her question at one side, the line under the design. */
const FOOT = 40;
const GAP = 20;
/** Ms an answer is pointed at before the map makes room for what it would do, and ms before that goes: passing over one
 *  moves nothing. */
const RESTS = 140;
const LEAVES = 220;
/** Ms it stays after the pointer left the answer for the line that names what it would do: the way there takes a while. */
const WAY = 2500;

const NO_PARTS: readonly LabOfferPart[] = [];
/** What is pointed at for longer than a hand takes to pass over it. */
function useRested<T>(now: T | null, held: boolean, leaves: number): T | null {
  const [rested, setRested] = useState(now);
  useEffect(() => {
    if (!now && held) return;
    const id = setTimeout(() => setRested(now), now ? RESTS : leaves);
    return () => clearTimeout(id);
  }, [now, held, leaves]);
  return rested;
}

export function CanvasView(props: ViewProps) {
  const { lab, turn, docked, floor, room, reach, page = null, pageWide = 0, onSide, onPick, onPoint, onChange, onUndo, onRedo, onAbout, onKeep } = props;
  const host = useRef<HTMLDivElement>(null);

  // ---------- which place stands in the middle ----------
  const [stands, setStands] = useState<{ id: string | null; seek: Seek | null }>({ id: null, seek: null });
  const inside = useMemo(() => (stands.id ? insideOf(lab, stands.id) : null), [lab, stands.id]);
  const middle = inside?.id ?? null;
  const stepTo = useCallback((id: string | null) => setStands({ id, seek: null }), []);
  useEffect(() => useStanding.setState({ middle }), [middle]);
  useEffect(() => {
    useStanding.setState({ step: stepTo });
    return () => useStanding.setState({ middle: null, step: null });
  }, [stepTo]);
  const seen = useMemo(() => aboveOf(lab), [lab]);
  const seek = (ids: readonly string[], as: Seek["as"]): boolean => {
    const id = seatOf(lab, ids, middle);
    if (id === middle) return false;
    setStands({ id, seek: { ids, as } });
    return true;
  };
  // what waits is gone through on the whole map
  const which = useWalking((s) => s.which);
  const nth = useWalking((s) => s.nth);
  useEffect(() => {
    if (!which || !middle) return;
    stepTo(null);
    const id = setTimeout(() => walk(which), 80);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each beginning
  }, [nth]);
  /** How a place was left holds while one stands in it; only the whole map is kept with the design. */
  const [inner, setInner] = useState<{ of: string | null; folds: Folds; offs: Offs; sides: Sides }>(NOWHERE);
  // all right under its branches when that can be read at once, else the few that carry each
  const first = useMemo(() => atDepth(inside && inside.lab.areas.length + inside.lab.points.filter((p) => !p.under).length <= AT_ONCE ? 2 : 1), [inside]);
  const own = useMemo(() => (inner.of === middle ? inner : { ...NOWHERE, folds: first, of: middle }), [inner, middle, first]);
  /** The same one as long as one stands there: the map ties what it does to it. */
  const left = useCallback((to: (had: typeof own) => Partial<typeof own>) => setInner((had) => {
    const was = had.of === middle ? had : { ...NOWHERE, folds: first, of: middle };
    return { ...was, ...to(was) };
  }), [middle, first]);
  const innerFolds = useCallback((folds: Folds) => left(() => ({ folds })), [left]);
  const [face, setFace] = useState<string | null>(null);
  useEffect(() => setFace(getComputedStyle(host.current!).fontFamily), [turn]);
  const { ready, offs, sides, folds, back, ahead } = useGround();
  const after = lab.last?.n ?? 0;
  const steps = useMemo(() => ({ tidy: () => tidyUp(after), undo: back !== null || after ? onUndo : null, redo: ahead !== null && canAhead({ ahead }, lab.rounds) ? onRedo : null }), [after, back, ahead, lab.rounds, onUndo, onRedo]);

  // ---------- by hand ----------
  const add = async (at: string | null, words: string, on: string | null, called?: string): Promise<string | null> => {
    // in a place all that is written there is a part of it
    const up = inside ? (on ?? (at && at !== LAB_LOOSE ? at : inside.id)) : on;
    const under = up && lab.points.some((p) => p.id === up) ? up : null;
    const area = under ? lab.points.find((p) => p.id === under)!.area : inside ? up : at;
    const said = kept(words, area ? undefined : AREA_NAME);
    const { name, text } = called ? { name: called, text: words.replace(/\s+/g, " ").trim() } : said;
    const point = area ? [...(under ? standsAt(lab, under) : []), ...addPoint(area, name, { text, ...(under ? { under } : {}) })] : [];
    // the place for what belongs nowhere yet is there as soon as something is put into it; asked for twice it is one
    const place: LabChange[] = area === LAB_LOOSE ? [{ do: "area_add", id: LAB_LOOSE, name: t("lab.sort.name"), about: t("lab.sort.name") }] : [];
    const round = await onChange(area ? [...place, ...point] : [addArea(name, text)]);
    return round?.changed.find((c) => c.what === "new" && c.id !== LAB_LOOSE)?.id ?? null;
  };
  const change = async (id: string, words: string): Promise<boolean> => {
    const p = lab.points.find((x) => x.id === id);
    const a = lab.areas.find((x) => x.id === id);
    const one: LabChange | null = p ? reword(p, words) : a ? rewordArea(a, words) : null;
    return one ? !!(await onChange([one])) : true;
  };
  const into = async (id: string, to: string): Promise<boolean> => {
    const up = lab.points.find((p) => p.id === to);
    const round = await onChange([move(id, up?.area ?? to, up?.id)]);
    if (round) home([id], round.n);
    return !!round;
  };

  // ---------- hers ----------
  // what she adds has names of its own, also where the design has something under the same one
  const parts = useMemo(() => {
    // what something new touches is told from above: forty ties drawn here would hide the map
    const all = (lab.offer?.parts ?? []).filter((p) => !onlyHits(p));
    const own = apart(lab, all.map((p) => p.changes));
    const each = all.map((p, i) => ({ ...p, changes: inside ? inward(inside, own[i]!) : own[i]! }));
    return inside ? each.filter((p) => p.changes.length) : each;
  }, [lab, inside]);
  const offered = useMemo(() => (parts.length ? wouldOf(inside?.lab ?? lab, inside ? reachOf(inside.lab) : reach, parts.flatMap((p) => p.changes)) : null), [lab, inside, reach, parts]);
  /** One is at the line that names what an answer would do, or went to one of its names: until another answer is meant. */
  const [holds, setHolds] = useState<boolean | "there">(false);
  const pointed = !!props.would;
  useEffect(() => {
    if (pointed) setHolds(false);
  }, [pointed]);
  // a hand on the map ends it: "Back" is gone then too
  const from = useAttention((s) => s.from);
  useEffect(() => {
    if (!from) setHolds((had) => (had === "there" ? false : had));
  }, [from]);
  const hold = useCallback((to: boolean | "there") => setHolds((had) => (to !== false && had === "there" ? had : to === false && had === "there" && useAttention.getState().from ? had : to)), []);
  const rested = useRested(props.would, holds !== false, docked ? WAY : LEAVES);
  // what was reckoned for a design says nothing of the next one
  const shownFor = useRef(lab.rev);
  if (rested === props.would) shownFor.current = lab.rev;
  const would = shownFor.current === lab.rev ? rested : null;

  const rtl = document.documentElement.dir === "rtl";
  // a page stands beside the map, at the side her question is not at
  useEffect(() => {
    if (page) onSide?.(rtl ? "right" : "left");
  }, [page, rtl, onSide]);
  /** How far the map reaches out over its place, at the top and at each side, and how high it is. */
  const [out, setOut] = useState({ top: 0, side: 0, high: 0 });
  useEffect(() => {
    const [r, p] = [host.current!.getBoundingClientRect(), host.current!.parentElement!.getBoundingClientRect()];
    const next = { top: p.top - r.top, side: p.left - r.left, high: host.current!.clientHeight };
    setOut((had) => (had.top === next.top && had.side === next.side && had.high === next.high ? had : next));
  }, [room?.height, room?.width, turn]);
  const foot = room && out.high > room.height ? out.high - room.height - out.top : FOOT;
  const insets: Insets = useMemo(() => {
    const [hers, other] = [docked ? DOCK + GAP : 0, page ? pageWide + GAP : 0];
    return { top: out.top, bottom: foot, left: out.side + (rtl ? hers : other), right: out.side + (rtl ? other : hers) };
  }, [rtl, docked, page, pageWide, foot, out]);
  const read = useCallback(
    (id: string | null) => {
      const it = id?.startsWith("ask:") || id === HEART ? null : id;
      onPick(it);
      onPoint(it);
    },
    [onPick, onPoint],
  );
  return (
    <div ref={host} className="lm-lab-cv">
      {face !== null && ready ? (
        <MindMap
          key={`${lab.space_id}:${middle ?? ""}`}
          lab={inside?.lab ?? lab}
          middle={middle}
          above={inside && inside.way.length > 1 ? inside.way[inside.way.length - 2]!.id : null}
          onInto_={stepTo}
          onSeek={seek}
          seek={stands.seek}
          away={inside ? (id) => awayOf(lab, inside, id) : undefined}
          insets={inside ? { ...insets, top: insets.top + WAY_HIGH } : insets}
          flip={rtl}
          letters={floor / 12}
          face={face}
          turn={turn}
          calm={motionStilled()}
          offs={inside ? own.offs : offs}
          sides={inside ? own.sides : sides}
          folds={inside ? own.folds : folds}
          steps={steps}
          onFolds={inside ? innerFolds : fold}
          onSides={inside ? (sides) => left(() => ({ sides })) : keepSides}
          onMove={inside ? (to) => left((had) => ({ offs: new Map([...had.offs, ...to]) })) : (offs) => moved(offs, after)}
          onAdd={add}
          onStand={inside ? NOBODY : settle}
          onPlaces={props.onPlaces}
          onReword={change}
          onInto={into}
          onTie={async (id, on) => !!(await onChange([tie(id, on)]))}
          onWithout={(id) => {
            const none = emptyOf(id);
            const p = none && lab.points.find((x) => x.id === none.of);
            if (p) void onChange([{ do: "point_change", id: p.id, without: [...(p.without ?? []), none.name] }]);
          }}
          onHold={hold}
          onOut={(id) => void onChange([takeOut(id)])}
          onKeep={(id, keep) => onKeep([id], keep)}
          onAbout={onAbout}
          onRead={read}
          ask={inside && !props.ask?.touches.some((id) => inside.lab.points.some((p) => p.id === id)) ? null : props.ask}
          picked={props.answering}
          meant={props.over}
          busy={props.waits}
          onOver={props.onOver}
          onPick={props.onAnswer}
          onOwn={props.onOwn}
          onLater={props.onLater}
          would={inside ? offered : (would ?? offered)}
          parts={would && !inside ? NO_PARTS : parts}
          onPart={props.onPart}
          again={props.again}
          was={props.was}
          clash={props.marks.clash}
          onHolds={props.onHolds}
          onIdea={props.onIdea}
          onList={props.onList}
          drafts={props.drafts}
          under={props.under}
          docked={docked}
          small={seen.places.length > SMALL_FROM ? (at) => <MiniRing className="lm-mind-small" style={at} design={seen} at={middle ?? HEART} onOpen={() => show("above")} /> : undefined}
        />
      ) : null}
      {inside && <Way all={lab.name} inside={inside} insets={insets} onGo={stepTo} />}
    </div>
  );
}

const NOBODY = () => undefined;
/** From so many places on the small picture beside the map is all of the design from above, and leads there. */
const SMALL_FROM = 40;
/** Names of a place that fit the window at a size that can be read. */
const AT_ONCE = 26;
/** Px of the line that says where one stands. */
const WAY_HIGH = 34;
const NOWHERE: { of: string | null; folds: Folds; offs: Offs; sides: Sides } = { of: null, folds: atDepth(1), offs: new Map(), sides: new Map() };

/** What a place in here is tied to elsewhere, with the reason. */
function awayOf(lab: Lab, inside: Inside, id: string): Tied[] {
  return inside.ties.flatMap((l) => {
    const other = l.point === id ? l.on : l.on === id ? l.point : null;
    const name = other && lab.points.find((p) => p.id === other)?.name;
    return name ? [{ id: other!, name, why: l.why }] : [];
  });
}

/** From the whole map down to the place in the middle: each a way back out. */
function Way({ all, inside, insets, onGo }: { all: string; inside: Inside; insets: Insets; onGo: (id: string | null) => void }) {
  const steps = inside.way.slice(0, -1);
  return (
    <nav className="lm-mind-way" aria-label={t("lab.inside.way")} style={{ insetBlockStart: insets.top + 14, left: insets.left + 22, right: insets.right + 22 }}>
      <button type="button" dir="auto" onClick={() => onGo(null)}>
        {all}
      </button>
      {steps.map((s) => (
        <button key={s.id} type="button" dir="auto" onClick={() => onGo(s.id)}>
          {s.name}
        </button>
      ))}
      <b dir="auto" aria-current="location">
        {inside.way[inside.way.length - 1]!.name}
      </b>
    </nav>
  );
}
