// What lies over the map in its own size: how much of it is unfolded, how near one is, the row of steps, and the small map
// that says where one is. Words with a line under the one that is worn; no boxes.

import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import type { CanvasApi } from "../../canvas/Canvas";
import { boundsOf, type Placed } from "./arrange";
import { seen, toScreen } from "../../canvas/camera";
import type { Box, Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import type { Depth } from "./folds";
import type { Tree } from "./tree";

/** What was done to where things stand; null when there is nothing to take back, or nothing that can stand again. */
export interface Steps {
  tidy: () => void;
  undo: (() => void) | null;
  redo: (() => void) | null;
}
const EDGE = 14;
/** Px above and below that the bars take: where the map brings one, nothing stands under them. */
export const TAKEN = { top: 50, bottom: 48 };
const DEPTHS = [
  [1, "lab.mind.depth.1"],
  [2, "lab.mind.depth.2"],
  [3, "lab.mind.depth.3"],
] as const;

export function Bars({ canvas, insets, depth, onDepth, onWhole, steps }: { canvas: RefObject<CanvasApi>; insets: Insets; depth: Depth; onDepth: (d: Depth) => void; onWhole: () => void; steps: Steps; }) {
  const near = useRef<HTMLOutputElement>(null);
  // written at each step by itself: React hears of the camera only now and then
  useLayoutEffect(() => {
    const say = () => {
      if (near.current) near.current.textContent = t("lab.map.percent", { n: Math.round((canvas.current?.camera().z ?? 1) * 100) });
    };
    say();
    return canvas.current?.watch(say);
  });
  const free = { left: insets.left + EDGE, right: insets.right + EDGE };
  return (
    <>
      <div className="lm-mind-bar" data-panel="" role="toolbar" aria-label={t("lab.map.zoom")} style={{ insetBlockStart: EDGE, ...free }}>
        <button type="button" aria-label={t("lab.map.farther")} onClick={() => canvas.current?.zoom(-1)}>
          −
        </button>
        <output ref={near} />
        <button type="button" aria-label={t("lab.map.closer")} onClick={() => canvas.current?.zoom(1)}>
          +
        </button>
        <button type="button" onClick={onWhole}>
          {t("lab.mind.whole")}
        </button>
      </div>
      <div className="lm-mind-bar" data-foot="" data-panel="" role="toolbar" aria-label={t("lab.mind.bar")} style={{ insetBlockEnd: insets.bottom + 6, ...free }}>
        {DEPTHS.map(([d, word]) => (
          <button key={d} type="button" aria-pressed={d === depth} onClick={() => onDepth(d)}>
            {t(word)}
          </button>
        ))}
        <i aria-hidden="true" />
        <button type="button" onClick={steps.tidy}>
          {t("lab.map.tidy")}
        </button>
        <button type="button" aria-label={t("lab.map.undo")} aria-disabled={!steps.undo || undefined} onClick={() => steps.undo?.()}>
          {t("lab.mind.undo")}
        </button>
        <button type="button" aria-label={t("lab.map.redo")} aria-disabled={!steps.redo || undefined} onClick={() => steps.redo?.()}>
          {t("lab.mind.redo")}
        </button>
      </div>
    </>
  );
}

const SMALL = { w: 230, h: 150, pad: 10 };
/** Where one is; gone while all of it is in sight. `standing`: where everything stands at this moment. */
export function Small({ canvas, insets, tree, standing, watch, flip }: { canvas: RefObject<CanvasApi>; insets: Insets; tree: Tree; standing: () => ReadonlyMap<string, Placed>; watch: (heard: () => void) => () => void; flip: boolean }) {
  const el = useRef<HTMLCanvasElement>(null);
  const was = useRef<{ box: Box; k: number } | null>(null);
  useLayoutEffect(() => {
    const draw = () => {
      const [c, on] = [canvas.current, el.current];
      const pen = on?.getContext?.("2d");
      const at = standing();
      if (!c || !on || !at.size) return;
      const [box, view, camera] = [boundsOf(at.values()), c.view(), c.camera()];
      const [a, b] = [toScreen(camera, view, box), toScreen(camera, view, { x: box.x + box.w, y: box.y + box.h })];
      const { size, insets: i } = view;
      const all = Math.min(a.x, b.x) >= i.left - 1 && Math.max(a.x, b.x) <= size.w - i.right + 1 && a.y >= i.top - 1 && b.y <= size.h - i.bottom + 1;
      on.toggleAttribute("data-idle", all);
      if (all || !pen) return;
      const ratio = window.devicePixelRatio || 1;
      if (on.width !== SMALL.w * ratio) [on.width, on.height] = [SMALL.w * ratio, SMALL.h * ratio];
      const k = Math.min((SMALL.w - 2 * SMALL.pad) / box.w, (SMALL.h - 2 * SMALL.pad) / box.h);
      was.current = { box, k };
      const style = getComputedStyle(on);
      const [hot, cool, you] = ["--lm-mt-hot", "--lm-mt-cool", "--lm-mt-you"].map((v) => style.getPropertyValue(v).trim()) as [string, string, string];
      const s = (flip ? -1 : 1) * k * ratio;
      pen.setTransform(s, 0, 0, k * ratio, (SMALL.w / 2) * ratio - (box.x + box.w / 2) * s, (SMALL.h / 2 - (box.y + box.h / 2) * k) * ratio);
      pen.clearRect(box.x - box.w, box.y - box.h, 3 * box.w, 3 * box.h);
      for (const [id, p] of at) {
        const twig = tree.twigs.get(id);
        const large = twig?.kind === "heart" || twig?.kind === "area";
        pen.fillStyle = large ? hot : twig?.kind === "ask" || twig?.draft ? you : cool;
        pen.globalAlpha = large ? 1 : 0.6;
        pen.fillRect(p.x, p.y + p.th, p.w, (large ? 3 : 1.6) / k);
      }
      pen.globalAlpha = 1;
      pen.strokeStyle = hot;
      pen.lineWidth = 1 / k;
      const v = seen(camera, view);
      const [l, t_] = [Math.max(box.x - (SMALL.pad - 1) / k, v.x), Math.max(box.y - (SMALL.pad - 1) / k, v.y)];
      pen.strokeRect(l, t_, Math.min(box.x + box.w + (SMALL.pad - 1) / k, v.x + v.w) - l, Math.min(box.y + box.h + (SMALL.pad - 1) / k, v.y + v.h) - t_);
    };
    draw();
    return watch(draw);
  });
  const go = (e: PointerEvent<HTMLCanvasElement>) => {
    const [r, at] = [e.currentTarget.getBoundingClientRect(), was.current];
    if (!at) return;
    const s = flip ? -at.k : at.k;
    canvas.current?.fly({ x: at.box.x + at.box.w / 2 + (e.clientX - r.left - SMALL.w / 2) / s, y: at.box.y + at.box.h / 2 + (e.clientY - r.top - SMALL.h / 2) / at.k, z: canvas.current.camera().z }, { jump: true });
  };
  return (
    <canvas
      ref={el}
      className="lm-mind-small"
      data-panel=""
      aria-hidden="true"
      style={{ width: SMALL.w, height: SMALL.h, insetBlockEnd: insets.bottom + 52, ...(flip ? { left: insets.left + EDGE } : { right: insets.right + EDGE }) }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        go(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && go(e)}
    />
  );
}
