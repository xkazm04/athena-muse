// Several are picked: what can be done with all of them, over them. It keeps its size, follows them by style alone and
// never leaves the screen, so that it can be reached while they cannot.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { boxToScreen } from "../../canvas/camera";
import type { Box } from "../../canvas/types";
import type { MapWords } from "./words";

/** Px between the bar and what is picked, and between it and the edge. */
const OFF = 12;

export interface PickActs {
  onAsk?: (ids: readonly string[]) => void;
  onOut?: (ids: readonly string[]) => void;
}

export function PickBar({ canvas, box, ids, words, areas, onInto, onAsk, onOut }: PickActs & { canvas: RefObject<CanvasApi | null>; box: Box; ids: readonly string[]; words: MapWords; /** Where they could go. */ areas: readonly { id: string; name: string }[]; onInto?: (ids: readonly string[], area: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [list, setList] = useState(false);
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
    [words.ask, onAsk],
    [words.out, onOut],
  ] as const;
  return (
    <div ref={el} className="lm-lm-bar" data-panel="" role="toolbar" aria-label={words.picked(ids.length)} style={{ left: 0 }} onKeyDown={(e) => e.key === "Escape" && list && (e.stopPropagation(), setList(false))}>
      <span>{words.picked(ids.length)}</span>
      {onInto && areas.length > 0 && (
        <button type="button" aria-haspopup="true" aria-expanded={list} onClick={() => setList(!list)}>
          {words.move}
        </button>
      )}
      {acts.map(([word, act]) => act && (
        <button key={word} type="button" onClick={() => act(ids)}>
          {word}
        </button>
      ))}
      {list && (
        <div className="lm-lm-menu" role="group" aria-label={words.move}>
          {areas.map((a) => (
            <button key={a.id} type="button" onClick={() => (setList(false), onInto?.(ids, a.id))}>
              {a.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
