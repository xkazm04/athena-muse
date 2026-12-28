// Several are picked: what can be done with all of them, over them. It keeps its size, follows them by style alone and
// never leaves the screen, so that it can be reached while they cannot.

import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { boxToScreen } from "../../canvas/camera";
import type { Box } from "../../canvas/types";
import type { MapWords } from "./words";

/** Px between the bar and what is picked, and between it and the edge. */
const OFF = 12;

export interface PickActs {
  onMove?: (ids: readonly string[]) => void;
  onAsk?: (ids: readonly string[]) => void;
  onOut?: (ids: readonly string[]) => void;
}

export function PickBar({ canvas, box, ids, words, onMove, onAsk, onOut }: PickActs & { canvas: RefObject<CanvasApi | null>; box: Box; ids: readonly string[]; words: MapWords }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [bar, c] = [el.current, canvas.current];
    if (!bar || !c) return;
    const { offsetWidth: w, offsetHeight: h } = bar;
    const place = () => {
      const v = c.view();
      const s = boxToScreen(c.camera(), v, box);
      const x = Math.max(v.insets.left + OFF, Math.min(v.size.w - v.insets.right - w - OFF, s.x + s.w / 2 - w / 2));
      const y = Math.max(v.insets.top + OFF, Math.min(v.size.h - v.insets.bottom - h - OFF, s.y - h - OFF));
      bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    place();
    return c.watch(place);
  });
  const acts = [
    [words.move, onMove],
    [words.ask, onAsk],
    [words.out, onOut],
  ] as const;
  return (
    <div ref={el} className="lm-lm-bar" data-panel="" role="toolbar" aria-label={words.picked(ids.length)} style={{ left: 0 }}>
      <span>{words.picked(ids.length)}</span>
      {acts.map(([word, act]) => act && (
        <button key={word} type="button" onClick={() => act(ids)}>
          {word}
        </button>
      ))}
    </div>
  );
}
