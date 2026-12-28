// The canvas itself: the whole world on one element that is moved and scaled as one, what keeps its size on the screen
// (names, signs) laid over it, and the hand on it. While somebody moves, only styles are written; React draws again
// when they rest, and in steps on a long way (registry: canvas-graph/viewport-transform, render-budget). What stands in
// the world never hears of the camera: it is told the distance, which changes rarely.

import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { NO_INSETS, clampZ, distanceOf, fit, grow, meet, middle, panBy, seen, stop, toScreen, toWorld, zoomAt } from "./camera";
import { flight } from "./flight";
import type { Box, Camera, Distance, Insets, Spot, View } from "./types";
import "./canvas.css";

/** Px a pressed pointer moves before it is a drag: a click is never a drag of one pixel. */
export const SLOP = 4;
/** Ms without a step until one rests. */
const REST = 140;
/** How far one may move, in parts of the screen, and zoom, before what is on it is worked out again. */
const STEP = 0.3;
const ZOOMED = 1.25;
/** What is drawn around the screen, in parts of it: the edge is never seen coming. */
const MARGIN = 0.6;
/** Px an arrow key moves the ground. */
const NUDGE = 96;
/** Px of the ground's dots on the screen: never closer than this, and four times as far at most. */
const DOTS = 22;

/** What one sees, as React knows it: at rest, and in steps while one moves. */
export interface Seen {
  camera: Camera;
  view: View;
  distance: Distance;
  /** The part of the world worth drawing. */
  box: Box;
}

export interface CanvasApi {
  camera(): Camera;
  view(): View;
  /** Goes to a place, or to where one sees all of a box. The person's hand always wins: it ends the flight. */
  fly(to: Camera | Box, how?: { most?: number; pad?: number; jump?: boolean }): void;
  /** One stop in or out; 0 is 100 %. */
  zoom(step: 1 | -1 | 0): void;
  /** To where one sees all of it. */
  whole(jump?: boolean): void;
  /** The place in the world under a pointer (its `clientX`, `clientY`). */
  under(client: { clientX: number; clientY: number }): Spot;
}

export interface CanvasProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onDoubleClick"> {
  /** What a screen reader calls it. */
  label: string;
  /** All that stands on it: what "all of it" shows. */
  bounds: Box;
  insets?: Insets;
  /** Where one begins; all of it when not given. */
  start?: Camera;
  /** What stands in the world, in px at 100 %. */
  world: (see: Seen) => ReactNode;
  /** What has a place in the world and its own size on the screen: `Pinned`. */
  pins?: (see: Seen) => ReactNode;
  /** Over all of it, on the screen. */
  children?: ReactNode;
  /** The empty ground was pressed, once or twice. */
  onGround?: (at: Spot, e: MouseEvent) => void;
  onTwice?: (at: Spot, e: MouseEvent) => void;
  onSeen?: (see: Seen) => void;
  /** Without flights: the person asked for less movement. */
  calm?: boolean;
  /** What a turn of the wheel does without a key, as in Figma: it moves the ground. Two fingers always do. */
  wheel?: "pan" | "zoom";
}

interface Pin {
  el: HTMLElement;
  at: Spot;
  least: number;
  most: number;
}
const Pins = createContext<((pin: Pin) => () => void) | null>(null);

/** Something with a place in the world and its own size on the screen. Between the zooms `least` and `most` it grows with
 *  the world, below and above it keeps its size; at 100 % it is as large as it is written. */
export function Pinned({ at, least = 1, most = 1, children, style, ...rest }: { at: Spot; least?: number; most?: number } & HTMLAttributes<HTMLDivElement>) {
  const el = useRef<HTMLDivElement>(null);
  const add = useContext(Pins);
  useLayoutEffect(() => (el.current && add ? add({ el: el.current, at: { x: at.x, y: at.y }, least, most }) : undefined), [add, at.x, at.y, least, most]);
  return (
    <div ref={el} {...rest} style={{ ...style, position: "absolute", insetBlockStart: 0, left: 0, transformOrigin: "0 0" }}>
      {children}
    </div>
  );
}

const isBox = (to: Camera | Box): to is Box => "w" in to;

/** Whether a turn of the wheel came from a mouse: whole notches of 120, and never sideways. */
const notched = (e: WheelEvent): boolean => {
  const turned = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
  return e.deltaMode === 1 || (e.deltaX === 0 && turned !== 0 && turned % 120 === 0);
};

export const Canvas = forwardRef<CanvasApi, CanvasProps>(function Canvas({ label, bounds, insets = NO_INSETS, start, world, pins, children, onGround, onTwice, onSeen, calm = false, wheel: turns = "pan", className, onKeyDown, ...rest }, api) {
  const root = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const live = useRef<Camera>(start ?? { x: 0, y: 0, z: 1 });
  const view = useRef<View>({ size: { w: 0, h: 0 }, insets });
  const all = useRef(new Set<Pin>());
  const placed = useRef(false);
  const wanted = useRef({ start, bounds });
  wanted.current = { start, bounds };
  const [see, setSee] = useState<Seen | null>(null);
  const last = useRef<Seen | null>(null);

  // ---------- writing it down ----------
  const place = useCallback((pin: Pin) => {
    const { x, y } = toScreen(live.current, view.current, pin.at);
    const k = Math.min(pin.most, Math.max(pin.least, live.current.z));
    pin.el.style.transform = `translate(${x}px, ${y}px)${k === 1 ? "" : ` scale(${k})`}`;
  }, []);
  const write = useCallback(() => {
    const c = live.current;
    const m = middle(view.current);
    const [x, y] = [m.x - c.x * c.z, m.y - c.y * c.z];
    if (plane.current) plane.current.style.transform = `translate(${x}px, ${y}px) scale(${c.z})`;
    if (ground.current) {
      let step = DOTS / 16;
      while (step * 16 * c.z < DOTS) step *= 4;
      const px = step * 16 * c.z;
      ground.current.style.backgroundSize = `${px}px ${px}px`;
      ground.current.style.backgroundPosition = `${x}px ${y}px`;
    }
    for (const pin of all.current) place(pin);
  }, [place]);
  const commit = useCallback(() => {
    const camera = { ...live.current };
    const now: Seen = { camera, view: view.current, distance: distanceOf(camera.z, last.current?.distance), box: seen(camera, view.current, MARGIN) };
    last.current = now;
    setSee(now);
  }, []);
  const resting = useRef<ReturnType<typeof setTimeout>>();
  const moved = useCallback(() => {
    write();
    root.current?.setAttribute("data-moving", "");
    clearTimeout(resting.current);
    resting.current = setTimeout(() => {
      root.current?.removeAttribute("data-moving");
      commit();
    }, REST);
    const [was, now] = [last.current, live.current];
    if (!was) return;
    const far = Math.hypot(now.x - was.camera.x, now.y - was.camera.y) * now.z > STEP * view.current.size.w;
    const by = now.z / was.camera.z;
    if (far || by > ZOOMED || by < 1 / ZOOMED || distanceOf(now.z, was.distance) !== was.distance) commit();
  }, [commit, write]);
  useEffect(() => () => clearTimeout(resting.current), []);
  useEffect(() => void (see && onSeen?.(see)), [see, onSeen]);
  // what React just drew is where the camera is now, not where it was when React began
  useLayoutEffect(write);

  const pin = useCallback(
    (one: Pin) => {
      all.current.add(one);
      place(one);
      return () => void all.current.delete(one);
    },
    [place],
  );

  // ---------- going somewhere ----------
  const flying = useRef(0);
  const halt = useCallback(() => {
    cancelAnimationFrame(flying.current);
    flying.current = 0;
  }, []);
  const go = useCallback(
    (to: Camera, jump: boolean) => {
      halt();
      const way = flight(live.current, to, view.current);
      if (jump || calm || !way.ms) {
        live.current = to;
        return moved();
      }
      const begun = performance.now();
      const step = (now: number) => {
        const t = (now - begun) / way.ms;
        live.current = way.at(t);
        flying.current = t < 1 ? requestAnimationFrame(step) : 0;
        moved();
      };
      flying.current = requestAnimationFrame(step);
    },
    [calm, halt, moved],
  );
  useEffect(() => halt, [halt]);
  const by = useCallback(
    (to: Camera) => {
      halt();
      live.current = to;
      moved();
    },
    [halt, moved],
  );
  const on = useCallback((e: { clientX: number; clientY: number }): Spot => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }, []);
  const self = useMemo<CanvasApi>(
    () => ({
      camera: () => ({ ...live.current }),
      view: () => view.current,
      fly: (to, { most, pad, jump = false } = {}) => go(isBox(to) ? fit(to, view.current, { ...(most ? { most } : {}), ...(pad !== undefined ? { pad } : {}) }) : { ...to, z: clampZ(to.z) }, jump),
      zoom: (step) => go(zoomAt(live.current, view.current, middle(view.current), step ? stop(live.current.z, step) : 1), false),
      whole: (jump = false) => go(fit(wanted.current.bounds, view.current), jump),
      under: (e) => toWorld(live.current, view.current, on(e)),
    }),
    [go, on],
  );
  useImperativeHandle(api, () => self, [self]);

  // ---------- its size ----------
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const size = { w: el.clientWidth, h: el.clientHeight };
      if (!size.w || !size.h) return;
      // what stood in the middle of the free part stays there when a panel comes or the window changes
      view.current = { size, insets: { top: insets.top, right: insets.right, bottom: insets.bottom, left: insets.left } };
      if (!placed.current) {
        placed.current = true;
        live.current = wanted.current.start ?? fit(wanted.current.bounds, view.current);
      }
      write();
      commit();
    };
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [commit, write, insets.top, insets.right, insets.bottom, insets.left]);

  // ---------- the hand ----------
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // what scrolls by itself keeps its wheel
      if ((e.target as Element).closest?.("[data-scroll]") && !e.ctrlKey) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey || (turns === "zoom" && notched(e) && !e.shiftKey)) {
        // two fingers come in small steps, a mouse in large ones
        const turned = e.deltaY * px;
        by(zoomAt(live.current, view.current, on(e), live.current.z * Math.exp(-turned * (Math.abs(turned) < 40 ? 0.01 : 0.0018))));
      } else by(panBy(live.current, -(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * px, -(e.shiftKey && !e.deltaX ? 0 : e.deltaY) * px));
    };
    // not passive: the page behind must neither scroll nor zoom
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [by, on, turns]);

  const hand = useRef<{ id: number; x: number; y: number; drags: boolean } | null>(null);
  const space = useRef(false);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const free = !(e.target as Element).closest("[data-thing], button, a, input, textarea, [contenteditable], [data-panel]");
    if (e.button === 1 || (e.button === 0 && (free || space.current))) {
      halt();
      hand.current = { id: e.pointerId, x: e.clientX, y: e.clientY, drags: false };
      if (e.button === 1) e.preventDefault();
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== e.pointerId) return;
    if (!h.drags) {
      if (Math.hypot(e.clientX - h.x, e.clientY - h.y) < SLOP) return;
      h.drags = true;
      root.current?.setPointerCapture?.(e.pointerId);
      root.current?.setAttribute("data-hand", "");
    }
    by(panBy(live.current, e.clientX - h.x, e.clientY - h.y));
    [h.x, h.y] = [e.clientX, e.clientY];
  };
  const dragged = useRef(false);
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== e.pointerId) return;
    hand.current = null;
    root.current?.removeAttribute("data-hand");
    dragged.current = h.drags;
    if (h.drags) requestAnimationFrame(() => (dragged.current = false));
  };
  const bare = (e: MouseEvent) => !dragged.current && !(e.target as Element).closest("[data-thing], button, a, input, textarea, [data-panel]");

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || (e.target as Element).closest("input, textarea, [contenteditable]")) return;
    if (e.key === " " && e.target === root.current) {
      space.current = true;
      e.preventDefault();
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === "+" || e.key === "=") self.zoom(1);
    else if (e.key === "-") self.zoom(-1);
    else if (e.key === "0") self.zoom(0);
    else if (e.key === "1") self.whole();
    else if (e.key.startsWith("Arrow") && e.target === root.current) {
      by(panBy(live.current, e.key === "ArrowLeft" ? NUDGE : e.key === "ArrowRight" ? -NUDGE : 0, e.key === "ArrowUp" ? NUDGE : e.key === "ArrowDown" ? -NUDGE : 0));
      e.preventDefault();
    }
  };

  const drawn = see && see.view.size.w ? see : null;
  return (
    <div
      {...rest}
      ref={root}
      className={`lm-cv${className ? ` ${className}` : ""}`}
      role="application"
      aria-label={label}
      tabIndex={0}
      data-distance={drawn?.distance}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keys}
      onKeyUp={(e) => void (e.key === " " && (space.current = false))}
      onClick={(e) => bare(e) && onGround?.(self.under(e), e)}
      onDoubleClick={(e) => bare(e) && onTwice?.(self.under(e), e)}
    >
      <div ref={ground} className="lm-cv__ground" aria-hidden />
      <div ref={plane} className="lm-cv__world">
        {drawn && world(drawn)}
      </div>
      <Pins.Provider value={pin}>
        <div className="lm-cv__pins">{drawn && pins?.(drawn)}</div>
      </Pins.Provider>
      {children}
    </div>
  );
});

/** Whether something in the world is worth drawing now. */
export const inSight = (see: Seen, b: Box, more = 0): boolean => meet(see.box, more ? grow(b, more) : b);

/** Where a box of the world stands, as a style: for what is drawn on it. */
export const standsAt = (b: Box): CSSProperties => ({ position: "absolute", left: 0, top: 0, width: b.w, height: b.h, transform: `translate(${b.x}px, ${b.y}px)` });
