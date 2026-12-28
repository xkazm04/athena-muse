// The design on the canvas, inside the lab: what the map is told about the design, and what the person does there as
// changes of it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LabChange } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { mapWords } from "../map/said";
import { mid, toScreen } from "../../canvas/camera";
import type { Insets, Spot } from "../../canvas/types";
import { give, settle } from "../ground";
import { DOCK } from "../LabStage";
import { LabMap, type MapApi } from "../map/LabMap";
import type { Spots } from "../map/place";
import { lookOf } from "../map/looks";
import type { Words } from "../map/write";
import { usePlaces } from "./canvas/places";
import { useSays } from "./canvas/says";
import { addArea, addPoint, move, reword, tie, said, takeOut } from "./hand";
import { useLook } from "./look";
import { reachOf } from "./reach";
import type { ViewProps } from "./types";
import "./canvasView.css";

/** What lies over the canvas, in px: her question at one side, the line under the design. */
const FOOT = 44;
const GAP = 20;

export function CanvasView(props: ViewProps) {
  const { lab, marks, again, turn, docked, picked, onPick, onOpen, onChange, onUndo, onRedo, onAbout, onPoint, onKeep, onIdea, onHolds, floor, page = null, pageWide = 0, onSide, back } = props;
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
    return one ? onChange([one]).then((round) => !!round) : undefined;
  };
  /** To another area is one step with where it was let go: Undo takes back both. */
  const into = async (ids: readonly string[], area: string, moved: Spots): Promise<boolean> => {
    const round = await onChange(ids.map((id) => move(id, area)));
    if (round) give(moved, round.n);
    return !!round;
  };
  const rest = async (id: string, on: string): Promise<boolean> => !!(await onChange([tie(id, on)]));
  const out = (ids: readonly string[]) => void onChange(ids.map((id): LabChange => takeOut(id)));
  const about = (ids: readonly string[]) => ids.forEach(onAbout);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- another language
  const words = useMemo(() => mapWords(), [turn]);
  const rtl = document.documentElement.dir === "rtl";
  const side = docked ? DOCK + GAP : 0;
  // a page stands beside its card and takes nothing of the ground but its own side
  const [at, setAt] = useState<"left" | "right" | null>(null);
  const insets: Insets = useMemo(() => {
    const wide = (of: "left" | "right") => (at === of ? pageWide + GAP : 0) + ((of === "left") === rtl ? side : 0);
    return { top: 0, bottom: FOOT, left: wide("left"), right: wide("right") };
  }, [rtl, side, at, pageWide]);
  const read = useRef<string | null>(null);
  useLayoutEffect(() => {
    const [m, was] = [map.current, read.current];
    read.current = page;
    if (!page) {
      setAt(null);
      // closed, the keyboard goes on from the card, unless it was put somewhere else
      if (was && back.current && (document.activeElement === document.body || !document.activeElement)) m?.focus(was);
      return;
    }
    const box = m && (m.at().boxes.get(page) ?? m.at().areas.get(page)?.box);
    if (!m || !box || was) return;
    const [view, on] = [m.view(), toScreen(m.camera(), m.view(), mid(box))];
    const to = on.x > (view.insets.left + view.size.w - view.insets.right) / 2 ? "left" : "right";
    setAt(to);
    onSide?.(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as a page opens or closes
  }, [page]);
  // what is read about stays in sight beside its page
  useEffect(() => {
    if (page && at) map.current?.to([page]);
  }, [page, at]);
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
          flip={rtl}
          letters={floor / 12}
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
          onInto={into}
          onTie={rest}
          onKeep={onKeep}
          onIdea={onIdea}
          onHolds={onHolds}
          reading={page}
          api={(a) => (map.current = a)}
          calm={motionStilled()}
        />
      ) : null}
    </div>
  );
}
