// What lies over the canvas in its own size: how near one is and the way to all of it, the way back when one is lost, and
// a mark at the edge behind which something was changed.

import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import type { CanvasApi, Seen } from "../../canvas/Canvas";
import { NO_INSETS, around, meet, middle, seen } from "../../canvas/camera";
import type { Box, Insets } from "../../canvas/types";
import { marksAt } from "./edge";
import type { Scene } from "./scene";
import { Again, Back, Chevron, Minus, Plus } from "./signs";
import type { MapWords } from "./words";

/** What the corner does to where things stand. One that is not there now is null and drawn faint: the others keep their place. */
export interface Steps {
  tidy: () => void;
  undo: (() => void) | null;
  redo: (() => void) | null;
}
export function Corner({ canvas, insets = NO_INSETS, flip, words, steps }: { flip?: boolean; canvas: RefObject<CanvasApi | null>; insets?: Insets; words: MapWords; steps?: Steps }) {
  const at = useRef<HTMLButtonElement>(null);
  // written at each step by itself: React hears of the camera only now and then
  useLayoutEffect(() => {
    const c = canvas.current;
    const say = () => {
      if (at.current && c) at.current.textContent = words.percent(Math.round(c.camera().z * 100));
    };
    say();
    return c?.watch(say);
  }, [canvas, words]);
  return (
    <div className="lm-lm-bar lm-lm-corner" data-panel="" role="toolbar" aria-label={words.zoom} style={{ insetBlockEnd: insets.bottom + 12, ...(flip ? { right: insets.right + 12 } : { left: insets.left + 12 }) }}>
      <button type="button" aria-label={words.farther} title={words.farther} onClick={() => canvas.current?.zoom(-1)}>
        <Minus />
      </button>
      <button ref={at} type="button" className="lm-lm-percent" title={words.full} onClick={() => canvas.current?.zoom(0)} />
      <button type="button" aria-label={words.closer} title={words.closer} onClick={() => canvas.current?.zoom(1)}>
        <Plus />
      </button>
      <button type="button" onClick={() => canvas.current?.whole()}>
        {words.all}
      </button>
      {steps && (
        <>
          <i aria-hidden="true" />
          <button type="button" onClick={steps.tidy}>
            {words.tidy}
          </button>
          <button type="button" aria-label={words.undo} title={words.undo} aria-disabled={steps.undo ? undefined : true} onClick={() => steps.undo?.()}>
            <Back />
          </button>
          <button type="button" aria-label={words.redo} title={words.redo} aria-disabled={steps.redo ? undefined : true} onClick={() => steps.redo?.()}>
            <Again />
          </button>
        </>
      )}
    </div>
  );
}

const LEAN = { left: "0, -50%", right: "-100%, -50%", up: "-50%, 0", down: "-50%, -100%" } as const;

/** `boxes`: where the cards stand; `fresh`: those just made or changed. */
export function Edges({ see, canvas, scene, boxes, fresh, words }: { see: Seen; canvas: RefObject<CanvasApi | null>; scene: Scene; boxes: ReadonlyMap<string, Box>; fresh: ReadonlySet<string>; words: MapWords }) {
  const screen = seen(see.camera, see.view);
  const lost = boxes.size > 0 && ![...boxes.values()].some((b) => meet(b, screen));
  const m = middle(see.view);
  const news = [...fresh].flatMap((id) => {
    const box = boxes.get(id);
    return box ? [[id, box] as const] : [];
  });
  return (
    <>
      {lost && (
        <button type="button" className="lm-lm-back" style={{ left: 0, transform: `translate(${m.x}px, ${m.y}px) translate(-50%, -50%)` }} onClick={() => canvas.current?.whole()}>
          {words.back}
        </button>
      )}
      {marksAt(news, see.camera, see.view).map(({ side, at, ids }) => {
        const thing = scene.things.get(ids[0]!)!;
        const more = ids.length > 1 ? words.more(ids.length - 1) : "";
        return (
          <button
            key={side}
            type="button"
            className="lm-lm-edge"
            data-hue={thing.hue === null ? undefined : ""}
            title={thing.name}
            aria-label={`${thing.name} ${more}`.trim()}
            style={{ left: 0, transform: `translate(${at.x}px, ${at.y}px) translate(${LEAN[side]})`, ...(thing.hue === null ? {} : { "--lm-hue": thing.hue }) } as CSSProperties}
            onClick={() => canvas.current?.fly(around(ids.map((id) => boxes.get(id)!)))}
          >
            <Chevron to={side} />
            <span dir="auto">{thing.name}</span>
            {more && <b>{more}</b>}
          </button>
        );
      })}
    </>
  );
}
