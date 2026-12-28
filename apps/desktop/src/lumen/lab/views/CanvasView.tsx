// The design on the canvas, inside the lab: what the map is told about the design, and what the person does there as
// changes of it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LabChange } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { mapWords } from "../map/said";
import type { Insets, Spot } from "../../canvas/types";
import { give, settle } from "../ground";
import { DOCK } from "../LabStage";
import { LabMap, type MapApi } from "../map/LabMap";
import { lookOf } from "../map/looks";
import type { Words } from "../map/write";
import { usePlaces } from "./canvas/places";
import { useSays } from "./canvas/says";
import { addArea, addPoint, reword, said, takeOut } from "./hand";
import { useLook } from "./look";
import { reachOf } from "./reach";
import type { ViewProps } from "./types";
import "./canvasView.css";

/** What lies over the canvas, in px: her question at one side, the line under the design. */
const FOOT = 44;
const GAP = 20;

export function CanvasView(props: ViewProps) {
  const { lab, marks, again, turn, docked, picked, onPick, onOpen, onChange, onUndo, onRedo, onAbout, onPoint } = props;
  const look = lookOf(useLook((s) => s.look));
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapApi | null>(null);
  const [face, setFace] = useState<string | null>(null);
  useEffect(() => setFace(getComputedStyle(host.current!).fontFamily), [turn]);

  // ---------- where things stand ----------
  const { ready, spots, settled, place, steps } = usePlaces(lab, look.id, onUndo, onRedo);
  const { lab: shown, ghosts, slots, marks: seen } = useSays(props, map);
  const reach = useMemo(() => reachOf(shown), [shown]);
  const looksAgain = useMemo(() => new Set(again.keys()), [again]);

  // ---------- by hand ----------
  const add = async (area: string | null, words: string, to: Spot): Promise<string | null> => {
    const { name, text } = said(words);
    const round = await onChange(area ? addPoint(area, name, text ? { text } : {}) : [addArea(name)]);
    const id = round?.changed.find((c) => c.what === "new")?.id ?? null;
    if (id) give(new Map([[id, to]]));
    return id;
  };
  const change = (id: string, words: Words) => {
    const p = lab.points.find((x) => x.id === id);
    const one = p && reword(p, words.name, words.text);
    if (one) void onChange([one]);
  };
  const out = (ids: readonly string[]) => void onChange(ids.map((id): LabChange => takeOut(id)));
  const about = (ids: readonly string[]) => ids.forEach(onAbout);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- another language
  const words = useMemo(() => mapWords(), [turn]);
  const rtl = document.documentElement.dir === "rtl";
  const side = docked ? DOCK + GAP : 0;
  const insets: Insets = useMemo(() => ({ top: 0, bottom: FOOT, left: rtl ? side : 0, right: rtl ? 0 : side }), [rtl, side]);
  // what is picked on the canvas comes back as what is picked: only what others pick is given to it, or several would never be
  const told = useRef<string | null>(null);
  const given = useRef<readonly string[]>([]);
  if (picked !== told.current) {
    told.current = picked;
    given.current = picked ? [picked] : [];
  }
  const heardPick = useCallback(
    (ids: readonly string[]) => {
      const one = ids.length === 1 ? ids[0]! : null;
      told.current = one;
      onPick(one);
      onPoint(one);
    },
    [onPick, onPoint],
  );
  return (
    <div ref={host} className="lm-lab-cv">
      {face !== null && ready ? (
        <LabMap
          key={lab.space_id}
          lab={shown}
          reach={reach}
          marks={seen ?? marks}
          again={looksAgain}
          ghosts={ghosts}
          slots={slots}
          look={look}
          insets={insets}
          face={face}
          turn={turn}
          label={lab.name}
          words={words}
          picked={given.current}
          onPicked={heardPick}
          onOpen={onOpen}
          onAsk={about}
          onOut={out}
          places={spots}
          settled={settled}
          onSettled={settle}
          onPlace={place}
          onPut={give}
          steps={steps}
          onAdd={add}
          onReword={change}
          api={(a) => (map.current = a)}
          calm={motionStilled()}
        />
      ) : null}
    </div>
  );
}
