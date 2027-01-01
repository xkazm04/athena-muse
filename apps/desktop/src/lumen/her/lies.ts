// Where she stands on a page that gives her a part of itself, and what steps back there for words: the Athena page
// (places/athena) and the signature (shell/Beside.tsx). The page says where its line is and which share of it is hers.

import { type RefObject, useEffect, useLayoutEffect, useState } from "react";
import { frameOf } from "../home/poses";
import { OVAL } from "../meeting/stage/camera";
import type { Stand } from "./scene";
import { useHer } from "./store";

/** How large a part of the page is, in its own px: what is in it is drawn for that size, not stretched to it. */
export function useBox(ref: RefObject<Element>, first: { w: number; h: number }): { w: number; h: number } {
  const [box, setBox] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w && h) setBox((had) => (had.w === w && had.h === h ? had : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const sees = new ResizeObserver(read);
    sees.observe(el);
    return () => sees.disconnect();
  }, [ref]);
  return box;
}

/** Words or a drawing stand there, in px of the window: what she is made of steps back behind them, and what sits on the line
 *  makes room. */
export function useVeil(left: number, top: number, right: number, bottom: number, gone = false): void {
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  useEffect(() => {
    if (!her || !there) return;
    her.words({ left, top, right, bottom }, gone);
    return () => her.words(null);
  }, [her, there, left, top, right, bottom, gone]);
}

/** A form that stands on the line is TALL times as high as the oval's half (home/poses.ts). */
const TALL = 2.355;
/** Between the bar and the oval. */
const OVER = 16;
/** She fades out over so much of the window's height above what stands between her and the line. */
const FADES = 0.12;

export interface Lies {
  stand: Stand;
  /** Px of the window: the line, and the oval around her. */
  ly: number;
  oval: { x: number; y: number; ry: number };
  /** Px for one unit of her world. */
  unit: number;
}
/** `line` and `x` are shares of the window; `under`: the px between the oval and the line, where words are. */
export function liesAt(w: number, h: number, { line, x = 0.5, under = 0, wide = 0.185, high = 1 }: { line: number; x?: number; under?: number; wide?: number; high?: number }): Lies {
  const { bar } = frameOf(h);
  const ly = Math.round(h * line) + 0.5;
  const free = ly - bar - OVER;
  const ry = Math.min((free * high - under) / 2, w * wide);
  const unit = ry / OVAL.ry;
  const oval = { x: w * x, y: ly - under - ry, ry };
  const cutA = line - Math.max(0.02, (under * 0.86) / h);
  return {
    ly,
    oval,
    unit,
    stand: { line: ly / h, her: { eyeX: oval.x / w, eyeY: oval.y / h, zoom: Math.min(h, w / 1.12) / unit, near: (TALL * ry) / ly, ringA: 0, ringR: 1, cutA, cutB: cutA - FADES, field: 1, below: 0.35, turn: x < 0.4 ? 0.2 : 0 } },
  };
}
