// A frame drawn over empty ground: what it touches is picked. While it is drawn all of it is style; the map hears of it
// once, at the end.

import { useCallback, useRef, type RefObject } from "react";
import type { CanvasApi, Grab } from "../../canvas/Canvas";
import { boxToScreen, meet } from "../../canvas/camera";
import type { Box, Spot } from "../../canvas/types";
import type { Arrangement } from "./look";

export const framed = (from: Spot, by: Spot): Box => ({ x: Math.min(from.x, from.x + by.x), y: Math.min(from.y, from.y + by.y), w: Math.abs(by.x), h: Math.abs(by.y) });

export function useFrame(root: RefObject<HTMLElement>, canvas: RefObject<CanvasApi>, at: RefObject<Arrangement>, add: (ids: string[]) => void) {
  const el = useRef<HTMLDivElement>(null);
  const grab = useCallback(
    (from: Spot): Grab => {
      let caught: string[] = [];
      const show = (ids: readonly string[]) => {
        const now = new Set(ids);
        for (const e of root.current?.querySelectorAll<HTMLElement>("[data-thing]") ?? []) e.toggleAttribute("data-caught", now.has(e.dataset.thing!));
      };
      const gone = () => {
        show([]);
        if (el.current) el.current.hidden = true;
      };
      return {
        move: (by) => {
          const box = framed(from, by);
          caught = [...at.current!.boxes].filter(([, b]) => meet(b, box)).map(([id]) => id);
          show(caught);
          const c = canvas.current!;
          const s = boxToScreen(c.camera(), c.view(), box);
          if (el.current) Object.assign(el.current.style, { transform: `translate(${s.x}px, ${s.y}px)`, width: `${s.w}px`, height: `${s.h}px` });
          if (el.current) el.current.hidden = false;
        },
        end: () => {
          gone();
          add(caught);
        },
        cancel: gone,
      };
    },
    [root, canvas, at, add],
  );
  return { grab, frame: <div ref={el} className="lm-lm-frame" hidden aria-hidden style={{ left: 0 }} /> };
}
