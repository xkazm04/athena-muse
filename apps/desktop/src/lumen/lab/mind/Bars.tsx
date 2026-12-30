// What lies over the map in its own size: how much of it is unfolded, how near one is, the row of steps, and the small map
// that says where one is. Words with a line under the one that is worn; no boxes.

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { CanvasApi } from "../../canvas/Canvas";
import { boundsOf, type Placed } from "./arrange";
import { boxToScreen, seen } from "../../canvas/camera";
import type { Box, Insets } from "../../canvas/types";
import { comma } from "../../locale/format";
import { isolated, t } from "../../locale/t";
import { useAttention } from "../views/attention";
import { inWindow } from "./clear";
import type { Depth } from "./folds";
import type { Turn } from "../views/before";
import { Pieces, Rolls, hinted, type Act } from "./Note";
import type { Way, Words } from "./says";
import type { Tree } from "./tree";

/** What was done to where things stand; null when there is nothing to take back, or nothing that can stand again. */
export interface Steps {
  tidy: () => void;
  undo: (() => void) | null;
  redo: (() => void) | null;
}
const EDGE = 14;
/** Px above and below that the bars take: where the map brings one, nothing stands under them. */
export const TAKEN = { top: 50, bottom: 14 };
const DEPTHS = [
  [1, "lab.mind.depth.1"],
  [2, "lab.mind.depth.2"],
  [3, "lab.mind.depth.3"],
] as const;

export function Bars({ canvas, insets, depth, onDepth, onWhole, onBack, onFind, onWrite, steps, flip }: { flip: boolean; canvas: RefObject<CanvasApi>; insets: Insets; depth: Depth; onDepth: (d: Depth) => void; onWhole: () => void; onBack: (() => void) | null; onFind: () => void; onWrite: () => void; steps: Steps }) {
  const near = useRef<HTMLOutputElement>(null);
  // written at each step by itself: React hears of the camera only now and then
  useLayoutEffect(() => {
    const say = () => {
      if (near.current) near.current.textContent = t("lab.map.percent", { n: Math.round((canvas.current?.camera().z ?? 1) * 100) });
    };
    say();
    return canvas.current?.watch(say);
  });
  const foot = useAttention((s) => s.foot);
  const free = { left: insets.left + EDGE, right: insets.right + EDGE };
  return (
    <>
      <div className="lm-mind-words lm-mind-bar" data-panel="" role="toolbar" aria-label={t("lab.map.zoom")} style={{ insetBlockStart: EDGE, ...free }}>
        {/* always there, so that nothing beside it moves when there is a way back */}
        <button type="button" data-back="" title={`${t("lab.back.hint")} (${isolated(flip ? "Alt+→" : "Alt+←")})`} aria-keyshortcuts={flip ? "Alt+ArrowRight" : "Alt+ArrowLeft"} aria-disabled={!onBack || undefined} onClick={() => onBack?.()}>
          {t("lab.says.back")}
        </button>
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
        <button type="button" title={t("lab.map.find")} aria-keyshortcuts="Control+F" onClick={onFind}>
          {t("lab.mind.find")}
        </button>
      </div>
      {foot &&
        createPortal(
          <div className="lm-mind-row" data-panel="" role="toolbar" aria-label={t("lab.mind.bar")}>
            {DEPTHS.map(([d, word]) => (
              <button key={d} type="button" aria-pressed={d === depth} onClick={() => onDepth(d)}>
                {t(word)}
              </button>
            ))}
            <i aria-hidden="true" />
            <button type="button" {...hinted(t("lab.write.open"), "W")} onClick={onWrite}>
              {t("lab.write.open")}
            </button>
            <button type="button" onClick={steps.tidy}>
              {t("lab.map.tidy")}
            </button>
            <button type="button" aria-label={t("lab.map.undo")} aria-disabled={!steps.undo || undefined} onClick={() => steps.undo?.()}>
              {t("lab.mind.undo")}
            </button>
            <button type="button" aria-label={t("lab.map.redo")} aria-disabled={!steps.redo || undefined} onClick={() => steps.redo?.()}>
              {t("lab.mind.redo")}
            </button>
          </div>,
          foot,
        )}
    </>
  );
}

interface SaidProps {
  insets: Insets;
  words: Words;
  /** Which of the places of an answer one sees. */
  nth?: string;
  acts: readonly Act[];
  /** What it would say, beside what it says. */
  turns?: readonly Turn[];
  onGo: (id: string) => void;
  /** The words are about what the person just did: what that was stands before them, with its Undo. */
  after: boolean;
  /** Something else has the row. */
  idle: boolean;
  /** The pointer or the keyboard is on it: what it says stays. */
  onHold: (held: boolean) => void;
}
/** What an answer would do or did, with the ways there and the ways on; else what happened last (Foot.tsx puts it here). */
export function Said({ insets, words, nth, acts, turns = [], after, idle, onGo, onHold }: SaidProps) {
  const says = words.map((w) => (typeof w === "string" ? w : "id" in w ? w.id : w.more.length)).join("|");
  /** The sentence whose names are all asked for. */
  const [all, setAll] = useState("");
  const place = useCallback((news: HTMLElement | null) => useAttention.setState({ news }), []);
  const way = (w: Way) => (
    <button key={w.id} type="button" onClick={() => onGo(w.id)}>
      <bdi>{w.name}</bdi>
    </button>
  );
  return (
    <div className="lm-mind-words lm-mind-bar lm-mind-said" data-panel="" data-idle={idle ? "" : undefined} style={{ insetBlockStart: EDGE, left: insets.left + EDGE, right: insets.right + EDGE, "--lm-mind-taken": `${insets.left + insets.right + 2 * EDGE}px` } as CSSProperties} onPointerEnter={() => onHold(true)} onPointerLeave={() => onHold(false)} onFocus={() => onHold(true)} onBlur={(e) => e.currentTarget.contains(e.relatedTarget) || onHold(false)}>
      <div ref={place} className="lm-mind-news" hidden={words.length > 0 && !after} />
      <span role="status">
        {words.map((w, i) =>
          typeof w === "string" ? (
            w
          ) : "id" in w ? (
            <Fragment key={`${i}${w.id}`}>{way(w)}</Fragment>
          ) : all === says ? (
            w.more.map((x) => (
              <Fragment key={x.id}>
                {comma()}
                {way(x)}
              </Fragment>
            ))
          ) : (
            <button key={i} type="button" onClick={() => setAll(says)}>
              {t("lab.says.more", { n: w.more.length })}
            </button>
          ),
        )}
      </span>
      {nth && (
        <span className="lm-mind-nth" role="status">
          {nth}
        </span>
      )}
      {acts.map((a) => (
        <button key={a.key ?? a.word} type="button" {...hinted(a.word, a.key)} onClick={a.act}>
          {a.word}
        </button>
      ))}
      {turns.length > 0 && (
        <div className="lm-mind-turns">
          <Rolls>
            {turns.map((x) => (
              <dl key={x.id} data-how={x.how}>
                {x.name && <dt className="lm-mind-turns__of"><bdi>{x.name}</bdi></dt>}
                {x.how === "changes" && (
                  <div>
                    <dt>{t("lab.says.walk.now")}</dt>
                    <dd dir="auto">
                      <Pieces of={x.was} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{t(`lab.turn.${x.how}`)}</dt>
                  <dd dir="auto">
                    <Pieces of={x.now} />
                  </dd>
                </div>
              </dl>
            ))}
          </Rolls>
        </div>
      )}
    </div>
  );
}

interface FinderProps {
  insets: Insets;
  typed: string;
  /** How many fit, and which of them one stands at; 0: none yet. */
  count: number;
  nth: number;
  onType: (words: string) => void;
  onStep: (by: 1 | -1) => void;
  /** Leaves with the view one had. */
  onLeave: () => void;
  /** Stays where it was found, with the keyboard on it. */
  onStay: () => void;
}
/** The field one finds a decision with. */
export function Finder({ insets, typed, count, nth, onType, onStep, onLeave, onStay }: FinderProps) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") return;
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    const does = e.key === "Escape" ? onLeave : e.key === "ArrowDown" && nth ? onStay : e.key === "Enter" && e.target === field.current ? () => onStep(e.shiftKey ? -1 : 1) : null;
    if (!does) return;
    e.preventDefault();
    does();
  };
  return (
    <div className="lm-mind-words lm-mind-bar lm-mind-find" data-panel="" role="search" onKeyDown={keys} style={{ insetBlockStart: EDGE, left: insets.left + EDGE, right: insets.right + EDGE }}>
      <input ref={field} type="text" dir="auto" aria-label={t("lab.map.find")} placeholder={t("lab.map.find")} value={typed} onChange={(e) => onType(e.target.value)} />
      <span role="status">{typed.trim() ? (nth ? t("lab.map.hits.nth", { nth, n: count }) : t(count ? "lab.map.hits" : "lab.map.hits.none", { n: count })) : ""}</span>
      <button type="button" disabled={!count} onClick={() => onStep(1)}>
        {t("lab.map.next")}
      </button>
      {nth > 0 && (
        <button type="button" onClick={onStay}>
          {t("lab.map.stand")}
        </button>
      )}
      <button type="button" onClick={onLeave}>
        {t("lab.map.close")}
      </button>
    </div>
  );
}

const SMALL = { w: 168, h: 108, pad: 8 };
/** Px round it that its soft edge takes, and px round a name where what belongs to it may stand. */
const SOFT = 12;
const ROUND = 60;
/** Whether words of the map stand under it at this moment. */
function onWords(small: HTMLElement, root: HTMLElement, canvas: CanvasApi, at: ReadonlyMap<string, Placed>): boolean {
  const [s, r, view, camera] = [small.getBoundingClientRect(), root.getBoundingClientRect(), canvas.view(), canvas.camera()];
  const near = (b: Box, by: number) => b.x < s.right + by && s.left - by < b.x + b.w && b.y < s.bottom + by && s.top - by < b.y + b.h;
  for (const [id, p] of at) {
    const b = boxToScreen(camera, view, p);
    if (!near({ ...b, x: b.x + r.x, y: b.y + r.y }, ROUND)) continue;
    for (const e of root.querySelectorAll(`[data-twig="${id}"]:not([data-gone]) > :is(.lm-mind-name, .lm-mind-about, .lm-mind-takes, .lm-mind-more, .lm-mind-note)`)) {
      const w = e.getBoundingClientRect();
      // what is too far away to be read is not there
      if (w.width && near({ x: w.x, y: w.y, w: w.width, h: w.height }, SOFT) && [e, e.parentElement!].every((x) => getComputedStyle(x).opacity !== "0")) return true;
    }
  }
  return false;
}
/** Where one is; gone while all of it is in sight, and while words stand under it: "Whole map" is in the bar.
 *  `standing`: where everything stands at this moment. */
/** Where a small picture of all of it stands: over the line under the map, at the end of the window. */
export const smallAt = (insets: Insets, flip: boolean): CSSProperties => ({ insetBlockEnd: insets.bottom + TAKEN.bottom, ...(flip ? { left: insets.left + EDGE } : { right: insets.right + EDGE }) });

export function Small({ root, canvas, insets, tree, standing, watch, flip }: { root: RefObject<HTMLElement>; canvas: RefObject<CanvasApi>; insets: Insets; tree: Tree; standing: () => ReadonlyMap<string, Placed>; watch: (heard: () => void) => () => void; flip: boolean }) {
  const el = useRef<HTMLCanvasElement>(null);
  const was = useRef<{ box: Box; k: number } | null>(null);
  const held = useRef(false);
  const again = useRef(() => {});
  useLayoutEffect(() => {
    const draw = () => {
      const [c, on] = [canvas.current, el.current];
      const pen = on?.getContext?.("2d");
      const at = standing();
      if (!c || !on || !at.size) return;
      const [box, view, camera] = [boundsOf(at.values()), c.view(), c.camera()];
      // while it is held it stays under the hand
      const all = inWindow(camera, view, box, insets) || (!held.current && !!root.current && onWords(on, root.current, c, at));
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
        pen.fillStyle = large ? hot : twig?.kind === "ask" || twig?.draft || twig?.sign ? you : cool;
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
    again.current = draw;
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
      style={{ width: SMALL.w, height: SMALL.h, ...smallAt(insets, flip) }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        held.current = true;
        go(e);
      }}
      onLostPointerCapture={() => {
        held.current = false;
        again.current();
      }}
      onPointerMove={(e) => e.buttons === 1 && go(e)}
    />
  );
}
