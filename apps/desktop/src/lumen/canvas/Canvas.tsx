// The canvas itself: the whole world on one element that is moved and scaled as one, what keeps its size on the screen
// (names, signs) laid over it, and the hand on it. While somebody moves, only styles are written; React draws again
// when they rest, and in steps on a long way (registry: canvas-graph/viewport-transform, render-budget). What stands in
// the world never hears of the camera: it is told the distance, which changes rarely.

import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { motionStilled } from "../../ui/look";
import { NO_INSETS, OVER, bring, clampZ, distanceOf, fit, grow, meet, middle, panBy, seen, stop, toScreen, toWorld, zoomAt, way } from "./camera";
import { flight } from "./flight";
import type { Box, Camera, Distance, Insets, Spot, View } from "./types";
import "./canvas.css";

/** Px a pressed pointer moves before it is a drag: a click is never a drag of one pixel. */
export const SLOP = 4;
/** Ms without a step until one rests. */
const REST = 140;
/** Ms after what stands on the ground has moved by itself in which a pointer that only lay there presses nothing: what is
 *  under it now is not what the person looked at. */
const SLID = 700;
/** Ms after the first picture in which it is fitted again when the letters have come and everything got another size. */
const FIRST = 1500;
/** How far one may move, in parts of the screen, and zoom, before what is on it is worked out again. */
const STEP = 0.3;
const ZOOMED = 1.25;
/** Ms a finger rests on something until it has hold of it. */
const RESTS = 450;
/** What is drawn around the screen, in parts of it: the edge is never seen coming. */
const MARGIN = 0.6;
/** Px an arrow key moves the ground. */
const NUDGE = 96;
/** Px of the ground's dots on the screen: never closer than this, and four times as far at most. */
const DOTS = 22;
/** Px from the edge where something held makes the ground move, and how fast at the edge itself, in px a second. */
const EDGE = 40;
const EDGE_PACE = 900;
/** Px one notch of a mouse's wheel moves the ground: Windows sends whole notches of 120. */
const NOTCH = 120;

/** What one sees, as React knows it: at rest, and in steps while one moves. */
export interface Seen {
  camera: Camera;
  view: View;
  distance: Distance;
  /** The part of the world worth drawing. */
  box: Box;
}

/** Something the hand took hold of. Nothing is told to it before the press is a drag. */
export interface Grab {
  begin?: () => void;
  /** How far it was pulled, in px of the world from where it was taken; also when the ground moved under a still hand. */
  move: (by: Spot, keys: { ctrl: boolean; alt: boolean }) => void;
  end: () => void;
  /** Escape, or the pointer was lost: all of it as it was. */
  cancel: () => void;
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
  /** Moves the ground just as far that one sees a box, at the zoom one has. */
  show(box: Box): void;
  /** The keyboard comes here without a ring around all of it: an arrow or Tab shows where one is. */
  take(): void;
  /** What stands on the ground moves by itself for so many ms: a pointer that lies still presses nothing until it is seen. */
  slid(ms: number): void;
  /** Told at every step of the camera, for what follows it by style alone. */
  watch(step: () => void): () => void;
}

export interface CanvasProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onDoubleClick"> {
  /** What a screen reader calls it. */
  label: string;
  /** All that stands on it: what "all of it" shows. */
  bounds: Box;
  insets?: Insets;
  /** The page reads from right to left (`View.flip`). */
  flip?: boolean;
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
  /** What a press takes hold of; null: what stands there is pressed, or the ground is moved. */
  onGrab?: (e: PointerEvent<HTMLElement>) => Grab | null;
  /** A finger rested on something: what is pressed with it from now on is carried. */
  onRest?: (e: PointerEvent<HTMLElement>) => void;
  /** The space bar was let go and the ground was not moved with it. */
  onSpace?: () => void;
  /** Whether it is a stop in the page's tab order itself; not while something on it is. */
  stop?: boolean;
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

/** The hand on the canvas, from the press on: places on the screen from the canvas's corner, `from` in the world. */
interface Hand {
  id: number;
  begun: Spot;
  at: Spot;
  from: Spot;
  drags: boolean;
  ctrl: boolean;
  alt: boolean;
  grab: Grab | null;
}
/** What is not empty ground. */
const HELD = "[data-thing], [data-hold], button, a, input, textarea, [contenteditable], [data-panel]";

/** What slides under a pointer: things and names in the world, not what lies over the canvas. */
const SLIDES = "[data-thing], [data-hold], [data-slides]";

const isBox = (to: Camera | Box): to is Box => "w" in to;

/** The notches a mouse's wheel was turned, down is more; 0 when two fingers did it: they come in steps of any size, and
 *  the browser gives them a `wheelDelta` of three times their way. */
export const notches = (e: Pick<WheelEvent, "deltaMode" | "deltaX" | "deltaY">): number => {
  const turned = (e as { wheelDeltaY?: number }).wheelDeltaY ?? 0;
  if (e.deltaMode === 1) return turned ? -turned / 120 : e.deltaY / 3;
  return e.deltaX === 0 && turned !== 0 && turned % 120 === 0 && turned !== -3 * e.deltaY ? -turned / 120 : 0;
};

export const Canvas = forwardRef<CanvasApi, CanvasProps>(function Canvas({ label, bounds, insets = NO_INSETS, flip = false, start, world, pins, children, onGround, onTwice, onSeen, onGrab, onRest, onSpace, stop: stops = true, calm = false, wheel: turns = "pan", className, onKeyDown, onKeyUp, onBlur, ...rest }, api) {
  const root = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const live = useRef<Camera>(start ?? { x: 0, y: 0, z: 1 });
  const view = useRef<View>({ size: { w: 0, h: 0 }, insets, flip });
  const all = useRef(new Set<Pin>());
  const watching = useRef(new Set<() => void>());
  const placed = useRef(0);
  /** Somebody went somewhere, by hand or by a flight, or took hold of something. */
  const gone = useRef(false);
  /** Until when what stands here moves by itself, and when the pointer moved last. */
  const slides = useRef(-Infinity);
  const pointed = useRef(0);
  const wanted = useRef({ start, bounds });
  wanted.current = { start, bounds };
  const [see, setSee] = useState<Seen | null>(null);
  const last = useRef<Seen | null>(null);

  // ---------- writing it down ----------
  const place = useCallback((pin: Pin) => {
    const { x, y } = toScreen(live.current, view.current, pin.at);
    const k = Math.min(pin.most, Math.max(pin.least, live.current.z));
    pin.el.style.transform = `translate(${x}px, ${y}px)${k === 1 ? "" : ` scale(${k})`}`;
    // what keeps its own size on a pinned thing that grows
    if (pin.least !== pin.most) pin.el.style.setProperty("--lm-pin", String(k));
  }, []);
  const write = useCallback(() => {
    const c = live.current;
    const m = middle(view.current);
    const [side, x, y] = [way(view.current), m.x - way(view.current) * c.x * c.z, m.y - c.y * c.z];
    if (plane.current) plane.current.style.transform = `translate(${x}px, ${y}px) scale(${side < 0 ? `-${c.z}, ` : ""}${c.z})`;
    if (ground.current) {
      let step = DOTS / 16;
      while (step * 16 * c.z < DOTS) step *= 4;
      const px = step * 16 * c.z;
      ground.current.style.backgroundSize = `${px}px ${px}px`;
      ground.current.style.backgroundPosition = `${x}px ${y}px`;
    }
    for (const pin of all.current) place(pin);
    for (const step of watching.current) step();
  }, [place]);
  const commit = useCallback(() => {
    const camera = { ...live.current };
    const now: Seen = { camera, view: view.current, distance: distanceOf(camera.z, last.current?.distance), box: seen(camera, view.current, MARGIN) };
    last.current = now;
    // for what is drawn in the world and must stay fine on the screen: a line of 2 px is calc(2px / var(--lm-zoom))
    plane.current?.style.setProperty("--lm-zoom", String(Math.round(camera.z * 1000) / 1000));
    setSee(now);
  }, []);
  const resting = useRef<ReturnType<typeof setTimeout>>();
  const hand = useRef<Hand | null>(null);
  const pull = useCallback(() => {
    const h = hand.current;
    if (!h?.drags || !h.grab) return;
    const p = toWorld(live.current, view.current, h.at);
    h.grab.move({ x: p.x - h.from.x, y: p.y - h.from.y }, { ctrl: h.ctrl, alt: h.alt });
  }, []);
  const moved = useCallback(() => {
    write();
    // what is held stays under the hand when the ground moves
    pull();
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
  }, [commit, write, pull]);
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
      gone.current = true;
      const way = flight(live.current, to, view.current);
      if (jump || calm || motionStilled() || !way.ms) {
        if (way.ms && !jump) slides.current = performance.now();
        live.current = to;
        return moved();
      }
      // from the first picture on: on a busy computer nothing of the way is jumped over
      let begun = 0;
      const step = (now: number) => {
        begun ||= now;
        const t = (now - begun) / way.ms;
        live.current = way.at(t);
        slides.current = now;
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
      gone.current = true;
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
      whole: (jump = false) => go(fit(wanted.current.bounds, view.current, { over: OVER }), jump),
      under: (e) => toWorld(live.current, view.current, on(e)),
      show: (box) => {
        const to = bring(live.current, view.current, box);
        if (to !== live.current) go(to, false);
      },
      take: () => {
        root.current?.setAttribute("data-unseen", "");
        root.current?.focus({ preventScroll: true });
      },
      slid: (ms) => void (slides.current = performance.now() + ms),
      watch: (step) => {
        watching.current.add(step);
        return () => void watching.current.delete(step);
      },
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
      // what stood in the middle of the free part stays there when the window changes; a panel that comes or goes lies
      // over the picture and moves nothing
      const was = view.current;
      view.current = { size, insets: { top: insets.top, right: insets.right, bottom: insets.bottom, left: insets.left }, flip };
      if (!placed.current) {
        placed.current = performance.now();
        live.current = wanted.current.start ?? fit(wanted.current.bounds, view.current, { over: OVER });
      } else if (was.size.w === size.w && was.size.h === size.h) {
        const [a, b] = [middle(was), middle(view.current)];
        live.current = { ...live.current, x: live.current.x + (way(view.current) * (b.x - a.x)) / live.current.z, y: live.current.y + (b.y - a.y) / live.current.z };
      }
      write();
      commit();
    };
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [commit, write, insets.top, insets.right, insets.bottom, insets.left, flip]);

  // the first picture is fitted before the letters have come: with them everything has its true size
  useLayoutEffect(() => {
    if (!placed.current || gone.current || wanted.current.start || performance.now() - placed.current > FIRST) return;
    live.current = fit({ x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h }, view.current, { over: OVER });
    write();
    commit();
  }, [bounds.x, bounds.y, bounds.w, bounds.h, write, commit]);

  // ---------- the hand ----------
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // what scrolls by itself keeps its wheel
      if ((e.target as Element).closest?.("[data-scroll]") && !e.ctrlKey) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? 16 : 1;
      const clicks = notches(e);
      const down = clicks ? clicks * NOTCH : e.deltaY * px;
      if (e.ctrlKey || e.metaKey || (turns === "zoom" && clicks && !e.shiftKey)) {
        // two fingers come in small steps, a mouse in large ones
        const turned = down;
        by(zoomAt(live.current, view.current, on(e), live.current.z * Math.exp(-turned * (Math.abs(turned) < 40 ? 0.01 : 0.0018))));
      } else if (e.shiftKey && !e.deltaX) by(panBy(live.current, view.current, -down, 0));
      else by(panBy(live.current, view.current, -e.deltaX * px, -down));
    };
    // not passive: the page behind must neither scroll nor zoom
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [by, on, turns]);

  /** Held: the ground is moved by a press anywhere. `used` once it was. */
  const space = useRef<"held" | "used" | null>(null);
  /** A drag has just ended, or was given up with the button still down: the click that follows is none. */
  const dragged = useRef(false);
  const edging = useRef(0);
  const edge = useCallback(() => {
    if (edging.current) return;
    let was: number | null = null;
    const step = (now: number) => {
      const h = hand.current;
      const { size, insets: i } = view.current;
      // only towards the side it is pulled to: what stands at an edge can be taken away from it in peace
      const deep = (at: number, begun: number, least: number, most: number) => (at < begun ? -Math.min(1, Math.max(0, (least + EDGE - at) / EDGE)) : Math.min(1, Math.max(0, (at - most + EDGE) / EDGE)));
      const [x, y] = h?.drags && h.grab ? [deep(h.at.x, h.begun.x, i.left, size.w - i.right), deep(h.at.y, h.begun.y, i.top, size.h - i.bottom)] : [0, 0];
      if (!x && !y) return void (edging.current = 0);
      const px = (EDGE_PACE * Math.min(50, now - (was ?? now - 16))) / 1000;
      was = now;
      live.current = panBy(live.current, view.current, -x * px, -y * px);
      moved();
      edging.current = requestAnimationFrame(step);
    };
    edging.current = requestAnimationFrame(step);
  }, [moved]);
  /** The hand lets go, whichever way it came to that. */
  const letGo = useCallback((how: "end" | "cancel") => {
    const h = hand.current;
    if (!h) return;
    hand.current = null;
    cancelAnimationFrame(edging.current);
    edging.current = 0;
    if (!h.drags) return;
    dragged.current = true;
    const el = root.current;
    if (el?.hasPointerCapture?.(h.id)) el.releasePointerCapture(h.id);
    el?.removeAttribute("data-hand");
    h.grab?.[how]();
  }, []);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      const h = hand.current;
      if (!h?.drags || !h.grab) return;
      if (e.key === "Escape" && e.type === "keydown") {
        e.preventDefault();
        e.stopPropagation();
        letGo("cancel");
      } else if (e.key === "Control" && h.ctrl !== (e.type === "keydown")) {
        h.ctrl = e.type === "keydown";
        pull();
      } else if (e.key === "Alt") {
        e.preventDefault(); // a menu would take the keyboard away
        if (h.alt === (e.type === "keydown")) return;
        h.alt = e.type === "keydown";
        pull();
      }
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      letGo("cancel");
    };
  }, [letGo, pull]);

  /** The fingers on it, on the screen. Two of them move and zoom it, whatever they lie on. */
  const fingers = useRef(new Map<number, Spot>());
  const rested = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(rested.current), []);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" && !(e.target as Element).closest("[data-panel], input, textarea, [contenteditable]")) {
      fingers.current.set(e.pointerId, on(e));
      if (fingers.current.size > 1) {
        halt();
        clearTimeout(rested.current);
        letGo("cancel");
        dragged.current = true;
        for (const id of fingers.current.keys()) root.current?.setPointerCapture?.(id);
        return;
      }
    }
    // the press stops what moves by itself, and is meant for nothing that came under the pointer meanwhile
    const slid = e.pointerType !== "touch" && performance.now() - slides.current < SLID && pointed.current < slides.current;
    halt();
    // a hand was on it: from now on it is never fitted by itself again
    gone.current = true;
    if (hand.current) return;
    dragged.current = false;
    const target = e.target as Element;
    if (slid && target.closest(SLIDES)) return void (dragged.current = true);
    if (target.closest("[data-panel], input, textarea, [contenteditable]")) return;
    const grounds = e.button === 1 || (e.button === 0 && !!space.current);
    if (space.current) space.current = "used";
    const touch = e.pointerType === "touch";
    const grab = !grounds && !touch && e.button === 0 ? (onGrab?.(e) ?? null) : null;
    if (!grounds && !grab && !touch && (e.button !== 0 || target.closest(HELD))) return;
    const at = on(e);
    hand.current = { id: e.pointerId, begun: at, at, from: toWorld(live.current, view.current, at), drags: false, ctrl: e.ctrlKey, alt: e.altKey, grab };
    if (e.button === 1) e.preventDefault();
    // one finger moves the ground, also from a card; resting on a card it takes hold of it
    if (touch && target.closest("[data-thing], [data-hold]"))
      rested.current = setTimeout(() => {
        const h = hand.current;
        if (!h || h.id !== e.pointerId || h.drags) return;
        dragged.current = true;
        onRest?.(e);
        h.grab = onGrab?.(e) ?? null;
      }, RESTS);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.movementX || e.movementY) pointed.current = performance.now();
    if (fingers.current.has(e.pointerId)) {
      const two = () => [...fingers.current.values()].slice(0, 2) as [Spot, Spot];
      const was = two();
      fingers.current.set(e.pointerId, on(e));
      if (fingers.current.size > 1) {
        const now = two();
        const [a, b] = [was, now].map(([p, q]) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, long: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)) })) as [Spot & { long: number }, Spot & { long: number }];
        return by(panBy(zoomAt(live.current, view.current, a, (live.current.z * b.long) / a.long), view.current, b.x - a.x, b.y - a.y));
      }
    }
    const h = hand.current;
    if (!h || h.id !== e.pointerId) return;
    const at = on(e);
    if (!h.drags) {
      if (Math.hypot(at.x - h.begun.x, at.y - h.begun.y) < (e.pointerType === "touch" ? 2 : 1) * SLOP) return;
      clearTimeout(rested.current);
      h.drags = true;
      root.current?.setPointerCapture?.(e.pointerId);
      root.current?.setAttribute("data-hand", h.grab ? "holds" : "");
      h.grab?.begin?.();
    }
    const was = h.at;
    h.at = at;
    [h.ctrl, h.alt] = [e.ctrlKey, e.altKey];
    if (h.grab) {
      pull();
      edge();
    } else by(panBy(live.current, view.current, at.x - was.x, at.y - was.y));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    clearTimeout(rested.current);
    if (hand.current?.id === e.pointerId) letGo(e.type === "pointerup" ? "end" : "cancel");
    // the click comes in the same moment as the release, if one comes at all
    if (e.type === "pointerup" && dragged.current) requestAnimationFrame(() => (dragged.current = false));
  };
  const bare = (e: MouseEvent) => !(e.target as Element).closest(HELD);

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab" || e.key.startsWith("Arrow")) root.current?.removeAttribute("data-unseen");
    gone.current = true;
    onKeyDown?.(e);
    if (e.defaultPrevented || (e.target as Element).closest("input, textarea, [contenteditable]")) return;
    if (e.key === " " && !(e.target as Element).closest("[data-panel], button")) {
      space.current ??= "held";
      e.preventDefault();
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === "+" || e.key === "=") self.zoom(1);
    else if (e.key === "-") self.zoom(-1);
    else if (e.key === "0") self.zoom(0);
    else if (e.key === "1") self.whole();
    else if (e.key.startsWith("Arrow") && e.target === root.current) {
      by(panBy(live.current, view.current, e.key === "ArrowLeft" ? NUDGE : e.key === "ArrowRight" ? -NUDGE : 0, e.key === "ArrowUp" ? NUDGE : e.key === "ArrowDown" ? -NUDGE : 0));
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
      tabIndex={stops ? 0 : -1}
      data-distance={drawn?.distance}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={(e) => e.target === root.current && up(e)}
      onClickCapture={(e) => dragged.current && (e.stopPropagation(), e.preventDefault())}
      // a finger that rests would open the menu of the page
      onContextMenu={(e) => (fingers.current.size > 0 || dragged.current) && e.preventDefault()}
      onKeyDown={keys}
      onBlur={(e) => {
        if (e.target === root.current) root.current.removeAttribute("data-unseen");
        onBlur?.(e);
      }}
      onKeyUp={(e) => {
        onKeyUp?.(e);
        if (e.key !== " ") return;
        if (space.current === "held") onSpace?.();
        space.current = null;
      }}
      onClick={(e) => bare(e) && onGround?.(self.under(e), e)}
      onDoubleClick={(e) => bare(e) && onTwice?.(self.under(e), e)}
    >
      <div ref={ground} className="lm-cv__ground" aria-hidden />
      <div ref={plane} className="lm-cv__world" data-flip={flip ? "" : undefined} style={{ left: 0 }}>
        {drawn && world(drawn)}
      </div>
      <Pins.Provider value={pin}>
        <div className="lm-cv__pins" style={{ left: 0 }}>{drawn && pins?.(drawn)}</div>
      </Pins.Provider>
      {children}
    </div>
  );
});

/** Whether something in the world is worth drawing now. */
export const inSight = (see: Seen, b: Box, more = 0): boolean => meet(see.box, more ? grow(b, more) : b);

/** Where a box of the world stands, as a style: for what is drawn on it. */
export const standsAt = (b: Box): CSSProperties => ({ position: "absolute", left: 0, top: 0, width: b.w, height: b.h, transform: `translate(${b.x}px, ${b.y}px)` });
