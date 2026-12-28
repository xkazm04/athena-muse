// The design as a mind map, inside the lab: how it was left, and what the person does there as changes of it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LabChange } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { canAhead, fold, home, keepSides, move as moved, tidyUp, useGround } from "../ground";
import { DOCK } from "../LabStage";
import { MindMap } from "../mind/MindMap";
import type { Typed } from "../mind/Note";
import { addPoint, move, reword, said, takeOut, tie } from "./hand";
import type { ViewProps } from "./types";
import "./canvasView.css";

/** What lies over the canvas, in px: her question at one side, the line under the design. */
const FOOT = 44;
const GAP = 20;

export function CanvasView({ lab, turn, docked, floor, page = null, pageWide = 0, onSide, onPick, onPoint, onChange, onUndo, onRedo, onAbout, onKeep }: ViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [face, setFace] = useState<string | null>(null);
  useEffect(() => setFace(getComputedStyle(host.current!).fontFamily), [turn]);
  const { ready, offs, sides, folds, back, ahead } = useGround();
  const after = lab.last?.n ?? 0;
  const steps = useMemo(() => ({ tidy: () => tidyUp(after), undo: back !== null || after ? onUndo : null, redo: ahead !== null && canAhead({ ahead }, lab.rounds) ? onRedo : null }), [after, back, ahead, lab.rounds, onUndo, onRedo]);

  // ---------- by hand ----------
  const add = async (area: string, words: string, on: string | null): Promise<string | null> => {
    const { name, text } = said(words);
    const round = await onChange(addPoint(area, name, { ...(text ? { text } : {}), ...(on ? { on: [on] } : {}) }));
    return round?.changed.find((c) => c.what === "new")?.id ?? null;
  };
  const change = async (id: string, words: Typed): Promise<boolean> => {
    const p = lab.points.find((x) => x.id === id);
    const one: LabChange | null = p ? reword(p, words.name, words.text) : null;
    return one ? !!(await onChange([one])) : true;
  };
  const into = (id: string, area: string) => void onChange([move(id, area)]).then((round) => round && home([id], round.n));

  const rtl = document.documentElement.dir === "rtl";
  // a page stands beside the map, at the side her question is not at
  useEffect(() => {
    if (page) onSide?.(rtl ? "right" : "left");
  }, [page, rtl, onSide]);
  const insets: Insets = useMemo(() => {
    const [hers, other] = [docked ? DOCK + GAP : 0, page ? pageWide + GAP : 0];
    return { top: 0, bottom: FOOT, left: rtl ? hers : other, right: rtl ? other : hers };
  }, [rtl, docked, page, pageWide]);
  const read = useCallback(
    (id: string | null) => {
      onPick(id);
      onPoint(id);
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
          onReword={change}
          onInto={into}
          onTie={(id, on) => void onChange([tie(id, on)])}
          onOut={(id) => void onChange([takeOut(id)])}
          onKeep={(id, keep) => onKeep([id], keep)}
          onAbout={onAbout}
          onRead={read}
        />
      ) : null}
    </div>
  );
}
