// The design as a mind map, inside the lab: how it was left, and what the person does there as changes of it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LAB_LOOSE, type LabChange, type LabOfferPart } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { canAhead, fold, home, keepSides, move as moved, settle, tidyUp, useGround } from "../ground";
import { t } from "../../locale/t";
import { DOCK } from "../LabStage";
import { MindMap } from "../mind/MindMap";
import { HEART } from "../mind/tree";
import { useAttention } from "./attention";
import { AREA_NAME, addArea, addPoint, kept, move, reword, rewordArea, takeOut, tie } from "./hand";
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
  const [face, setFace] = useState<string | null>(null);
  useEffect(() => setFace(getComputedStyle(host.current!).fontFamily), [turn]);
  const { ready, offs, sides, folds, back, ahead } = useGround();
  const after = lab.last?.n ?? 0;
  const steps = useMemo(() => ({ tidy: () => tidyUp(after), undo: back !== null || after ? onUndo : null, redo: ahead !== null && canAhead({ ahead }, lab.rounds) ? onRedo : null }), [after, back, ahead, lab.rounds, onUndo, onRedo]);

  // ---------- by hand ----------
  const add = async (area: string | null, words: string, on: string | null): Promise<string | null> => {
    const { name, text } = kept(words, area ? undefined : AREA_NAME);
    const point = area ? addPoint(area, name, { text, ...(on ? { on: [on] } : {}) }) : [];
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
  const into = async (id: string, area: string): Promise<boolean> => {
    const round = await onChange([move(id, area)]);
    if (round) home([id], round.n);
    return !!round;
  };

  // ---------- hers ----------
  // what she adds has names of its own, also where the design has something under the same one
  const parts = useMemo(() => {
    const all = lab.offer?.parts ?? [];
    const own = apart(lab, all.map((p) => p.changes));
    return all.map((p, i) => ({ ...p, changes: own[i]! }));
  }, [lab]);
  const offered = useMemo(() => (parts.length ? wouldOf(lab, reach, parts.flatMap((p) => p.changes)) : null), [lab, reach, parts]);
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
          key={lab.space_id}
          lab={lab}
          insets={insets}
          flip={rtl}
          letters={floor / 12}
          face={face}
          turn={turn}
          calm={motionStilled()}
          offs={offs}
          sides={sides}
          folds={folds}
          steps={steps}
          onFolds={fold}
          onSides={keepSides}
          onMove={(offs) => moved(offs, after)}
          onAdd={add}
          onStand={settle}
          onPlaces={props.onPlaces}
          onReword={change}
          onInto={into}
          onTie={async (id, on) => !!(await onChange([tie(id, on)]))}
          onHold={hold}
          onOut={(id) => void onChange([takeOut(id)])}
          onKeep={(id, keep) => onKeep([id], keep)}
          onAbout={onAbout}
          onRead={read}
          ask={props.ask}
          picked={props.answering}
          meant={props.over}
          busy={props.waits}
          onOver={props.onOver}
          onPick={props.onAnswer}
          onOwn={props.onOwn}
          onLater={props.onLater}
          would={would ?? offered}
          parts={would ? NO_PARTS : parts}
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
        />
      ) : null}
    </div>
  );
}
