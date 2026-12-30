// The round tree in a window: all of a design at once. The wheel goes nearer to what is under the pointer and names come up
// there; a press goes to the place. What is lit is named beside the ring, with a line to where it stands.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { useColors } from "./colors";
import type { AboveDesign, AbovePlace, Lit, Tone } from "./design";
import { NAMES_FROM, paint } from "./paint";
import { ALL, around, between, eyeOn, held, nearer, ringOf, spotAt, type Eye, type Frame, type Named, type Point, type Ring as Laid, type Seat } from "./round";
import "./above.css";

/** What stands over the ring is told where everything is, as it moves. */
export interface RingView {
  ring: Laid;
  seats: ReadonlyMap<string, Seat>;
  frame: Frame;
  eye: Eye;
  size: { w: number; h: number };
  spot: (id: string) => Point | null;
}
export interface RingHands {
  /** Goes near enough that these fill the window; none: all of it again. */
  look: (ids: readonly string[]) => void;
  zoom: (by: number) => void;
}
export interface RingProps {
  design: AboveDesign;
  /** Where the person stands on the map. */
  at: string | null;
  lit?: readonly Lit[];
  onGo: (id: string) => void;
  /** A press beside every place. */
  onBeside?: () => void;
  insets: Insets;
  hands?: Ref<RingHands>;
  children?: (view: RingView) => ReactNode;
}

const NO_LIT: readonly Lit[] = [];
/** Px round a place in which the pointer means it. */
const REACH = 16;
const DRAG = 5;
const FLIES = 420;
const GROWS = 800;
/** More than this many lit names are a wall and no answer: then they are only lit. */
export const NAMED = 26;
/** Px left free beside the ring for the names round it. */
const ASIDE = 170;
const RIM = 24;
const LINE = { area: 26, lit: 23 };

const eased = (u: number) => 1 - (1 - u) ** 3;
const TONES: Record<Tone, "you" | "bad" | "cool" | "hot"> = { you: "you", bad: "bad", cool: "cool", soft: "hot" };

/** One step at a time towards 1, `ms` long; at once where nothing moves. */
function useSteps() {
  const run = useRef(0);
  useEffect(() => () => cancelAnimationFrame(run.current), []);
  return useCallback((ms: number, step: (s: number) => void) => {
    cancelAnimationFrame(run.current);
    if (motionStilled()) return step(1);
    const from = performance.now();
    const go = (now: number) => {
      const u = Math.min(1, Math.max(0, (now - from) / ms));
      step(u);
      if (u < 1) run.current = requestAnimationFrame(go);
    };
    run.current = requestAnimationFrame(go);
  }, []);
}

/** A design that changed grows from what it was. */
export function useSeats(ring: Laid): ReadonlyMap<string, Seat> {
  const [grown, setGrown] = useState<{ was: Laid | null; now: Laid; s: number }>({ was: null, now: ring, s: 1 });
  const steps = useSteps();
  if (grown.now !== ring) setGrown({ was: grown.now, now: ring, s: 0 });
  useEffect(() => {
    if (grown.s !== 0) return;
    steps(GROWS, (u) => setGrown((had) => (had.now === ring ? { ...had, s: eased(u) } : had)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each new ring
  }, [ring]);
  return useMemo(() => (grown.now === ring ? between(grown.was, ring, grown.s) : ring.seats), [grown, ring]);
}

export function stateOf(p: AbovePlace): string {
  return t(p.state === "open" ? "lab.above.open" : p.state === "draft" ? "lab.above.draft" : p.state === "empty" ? "lab.above.empty" : "lab.above.kept");
}

export function Ring({ design, at, lit = NO_LIT, onGo, onBeside, insets, hands, children }: RingProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const face = useRef<HTMLElement>(null);
  const colors = useColors(root);
  const ring = useMemo(() => ringOf(design), [design]);
  const seats = useSeats(ring);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [eye, setEye] = useState<Eye>(ALL);
  const [over, setOver] = useState<string | null>(null);
  const spots = useRef<ReadonlyMap<string, Point>>(new Map());
  const steps = useSteps();

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    seen?.observe(el);
    return () => seen?.disconnect();
  }, []);
  const frame = useMemo<Frame>(() => {
    const [w, h] = [size.w - insets.left - insets.right, size.h - insets.top - insets.bottom];
    return { cx: insets.left + w / 2, cy: insets.top + h / 2, r: Math.max(40, Math.min(w / 2 - Math.min(ASIDE, w * 0.24), h / 2 - RIM)) };
  }, [size, insets]);

  // ---------- going nearer ----------
  const now = useRef({ eye, frame, ring, size, insets });
  now.current = { eye, frame, ring, size, insets };
  const fly = useCallback((to: Eye) => {
    const from = now.current.eye;
    steps(FLIES, (u) => {
      const s = eased(u);
      const mix = (a: number, b: number) => a + (b - a) * s;
      setEye(u >= 1 ? to : { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) });
    });
  }, [steps]);
  useImperativeHandle(hands, () => ({
    look: (ids) => {
      const { ring, frame, size, insets: i } = now.current;
      fly(ids.length ? eyeOn(ring, ids, frame, { w: (size.w - i.left - i.right) * 0.66, h: (size.h - i.top - i.bottom) * 0.72 }) : ALL);
    },
    zoom: (by) => fly(nearer(now.current.eye, now.current.frame, { x: now.current.frame.cx, y: now.current.frame.cy }, by)),
  }), [fly]);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // a wheel the window has not heard of itself would scroll the page
    const wheel = (e: globalThis.WheelEvent) => {
      if (!(e.target instanceof Element) || e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const by = Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.008 : 0.0016));
      steps(0, () => undefined);
      setEye((had) => nearer(had, now.current.frame, { x: e.clientX - r.left, y: e.clientY - r.top }, by));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [steps]);

  // ---------- the picture ----------
  const shades = useMemo(() => new Map(colors ? lit.filter((l) => ring.places.has(l.id)).map((l) => [l.id, colors[TONES[l.tone ?? "you"]]]) : []), [lit, colors, ring]);
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors || !size.w || !size.h) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const letters = parseFloat(getComputedStyle(face.current!).fontSize) || 15;
    spots.current = paint(pen, { ring, seats, hues: design.hues, frame, eye, colors, lit: shades, at, over, size, letters });
  }, [ring, seats, design.hues, frame, eye, colors, shades, at, over, size]);

  // ---------- the hand ----------
  const near = (x: number, y: number): string | null => {
    let [found, least] = [null as string | null, REACH];
    for (const [id, p] of spots.current) {
      const far = Math.hypot(p.x - x, p.y - y);
      if (far < least) [found, least] = [id, far];
    }
    return found;
  };
  const inside = (e: PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const drag = useRef<{ x: number; y: number; eye: Eye; moved: boolean } | null>(null);
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { ...inside(e), eye, moved: false };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const at = inside(e);
    const d = drag.current;
    if (!d) return setOver(near(at.x, at.y));
    if (!d.moved && Math.hypot(at.x - d.x, at.y - d.y) < DRAG) return;
    d.moved = true;
    setOver(null);
    setEye(held({ ...d.eye, x: d.eye.x + at.x - d.x, y: d.eye.y + at.y - d.y }, frame));
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const at = inside(e);
    const id = near(at.x, at.y);
    if (id) onGo(id);
    else onBeside?.();
  };
  /** Along the ring, inwards and outwards; what is reached is told as if it was pointed at. */
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const from = over ?? at ?? ring.middle;
    const up = ring.places.get(from)?.up;
    const row = up ? ring.kids.get(up)! : [from];
    const to: Record<string, () => string | undefined> = {
      ArrowRight: () => row[(row.indexOf(from) + 1) % row.length],
      ArrowLeft: () => row[(row.indexOf(from) - 1 + row.length) % row.length],
      ArrowDown: () => ring.kids.get(from)?.[0],
      ArrowUp: () => up ?? undefined,
    };
    const step = to[e.key];
    if (step) {
      e.preventDefault();
      return setOver(step() ?? from);
    }
    if (e.key === "Enter" && over) return onGo(over);
    if (e.key === "+" || e.key === "=") return fly(nearer(eye, frame, spots.current.get(from) ?? { x: frame.cx, y: frame.cy }, 1.5));
    if (e.key === "-") return fly(nearer(eye, frame, { x: frame.cx, y: frame.cy }, 1 / 1.5));
    if (e.key === "0") return fly(ALL);
  };

  const view: RingView = { ring, seats, frame, eye, size, spot: (id) => (seats.has(id) ? spotAt(seats.get(id)!, ring.deep, frame, eye) : null) };
  return (
    <div ref={root} className="lm-above-ring" tabIndex={0} role="application" aria-label={t("lab.above.ring", { name: ring.places.get(ring.middle)!.name, n: ring.places.size - 1 })} onKeyDown={key} onBlur={() => setOver(null)}>
      <i ref={face} className="lm-above-letters" aria-hidden="true" />
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} onPointerLeave={() => !drag.current && setOver(null)} data-over={over ? "" : undefined} />
      {children?.(view)}
      <Names view={view} lit={lit} hues={design.hues} insets={insets} onGo={onGo} />
      <Tip view={view} id={over} />
    </div>
  );
}

/** The areas by name round the ring; while something is lit, that by name. */
function Names({ view, lit, hues, insets, onGo }: { view: RingView; lit: readonly Lit[]; hues: Readonly<Record<string, number>>; insets: Insets; onGo: (id: string) => void }) {
  const { ring, seats, eye, size, spot, frame } = view;
  const named = useMemo(() => lit.filter((l) => ring.seats.has(l.id)), [lit, ring]);
  const few = named.length > 0 && named.length <= NAMED;
  const words = useRef<HTMLDivElement>(null);
  // where each stands while all of it is seen, once its letters are measured; nearer, they go apart with the ring
  const [at, setAt] = useState<readonly Named[]>([]);
  useLayoutEffect(() => {
    const el = words.current;
    if (!el || !size.w) return;
    const wide = new Map([...el.children].map((c) => [(c as HTMLElement).dataset["of"]!, (c as HTMLElement).scrollWidth]));
    const room = { top: insets.top + 4, bottom: size.h - insets.bottom - 4, left: insets.left + 10, right: size.w - insets.right - 10 };
    const all = [...ring.seats.values()].map((s) => spotAt(s, ring.deep, frame, ALL));
    const row = few ? named.map((l) => ({ id: l.id, a: ring.seats.get(l.id)!.a })) : ring.areas.map((id) => ({ id, a: (ring.seats.get(id)!.from + ring.seats.get(id)!.to) / 2 }));
    setAt(around(row.map((n) => ({ ...n, w: wide.get(n.id) ?? 80 })), all, frame, room, few ? LINE.lit : LINE.area, few));
  }, [named, few, ring, frame, size, insets]);
  const row = few ? named : ring.areas.map((id): Lit => ({ id }));
  const stand = new Map(at.map((n) => [n.id, { ...n, x: frame.cx + eye.x + (n.x - frame.cx) * eye.z, y: frame.cy + eye.y + (n.y - frame.cy) * eye.z }]));
  const hidden = eye.z >= NAMES_FROM;
  return (
    <>
      {few && !hidden ? (
        <svg className="lm-above-leads" aria-hidden="true">
          {named.map((l) => {
            const [n, from] = [stand.get(l.id), seats.has(l.id) ? spot(l.id) : null];
            return n && from ? <line key={l.id} data-tone={l.tone ?? "you"} x1={from.x} y1={from.y} x2={n.x + (n.left ? 5 : -5)} y2={n.y} /> : null;
          })}
        </svg>
      ) : null}
      <div ref={words} hidden={hidden}>
        {row.map(({ id }) => {
          const n = stand.get(id);
          const style = { ...(n ? { top: n.y, ...(n.left ? { right: size.w - n.x, maxWidth: n.x - 10 } : { left: n.x, maxWidth: size.w - n.x - 10 }) } : { visibility: "hidden" }), "--lm-hue": hues[id] ?? 200 };
          return (
            <button key={id} type="button" className="lm-above-name" data-of={id} data-area={few ? undefined : ""} data-area-hue={few ? undefined : ""} dir="auto" style={style as CSSProperties} onClick={() => onGo(id)}>
              {few ? fullName(ring, id) : ring.places.get(id)!.name}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Beside its like a part says whose it is: "One thing" alone is nobody's. */
export function fullName(ring: Laid, id: string): string {
  const place = ring.places.get(id)!;
  const up = place.up ? ring.places.get(place.up) : undefined;
  const twins = (n: string) => up?.up != null && (ring.kids.get(up.up) ?? []).some((k) => k !== up.id && (ring.kids.get(k) ?? []).some((x) => ring.places.get(x)!.name === n));
  return up && twins(place.name) ? t("lab.above.of", { whose: up.name, name: place.name }) : place.name;
}

function Tip({ view, id }: { view: RingView; id: string | null }) {
  const p = id ? view.spot(id) : null;
  const place = id ? view.ring.places.get(id) : undefined;
  const up = place?.up ? view.ring.places.get(place.up) : undefined;
  const [left, high] = [!!p && p.x > view.size.w / 2, !!p && p.y > view.size.h * 0.6];
  return (
    <div className="lm-above-tip" role="status" hidden={!place} style={p ? { ...(left ? { right: view.size.w - p.x + 16 } : { left: p.x + 16 }), ...(high ? { bottom: view.size.h - p.y + 12 } : { top: p.y + 12 }) } : undefined}>
      {place ? (
        <>
          {up && up.up !== null ? <small dir="auto">{up.name}</small> : null}
          <b dir="auto">{place.name}</b>
          {place.text ? <p dir="auto">{place.text}</p> : null}
          {place.state === "kept" ? null : <em data-state={place.state}>{stateOf(place)}</em>}
        </>
      ) : null}
    </div>
  );
}

/** The same ring, small, in a corner of the map: where one stands in all of it. */
export function MiniRing({ design, at, onOpen, className, style }: { design: AboveDesign; at: string | null; onOpen: () => void; className?: string; style?: CSSProperties }) {
  const root = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useColors(root);
  const ring = useMemo(() => ringOf(design), [design]);
  const seats = useSeats(ring);
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors || !el.clientWidth) return;
    const ratio = window.devicePixelRatio || 1;
    const w = el.clientWidth;
    if (el.width !== Math.round(w * ratio)) el.width = el.height = Math.round(w * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    paint(pen, { ring, seats, hues: design.hues, frame: { cx: w / 2, cy: w / 2, r: w / 2 - 7 }, eye: ALL, colors, lit: new Map(), at, over: null, size: { w, h: w }, letters: 12, small: true });
  }, [ring, seats, design.hues, colors, at]);
  return (
    <button ref={root} type="button" className={`lm-above-mini ${className ?? ""}`} style={style} aria-label={t("lab.above.mini")} title={t("lab.above.mini")} onClick={onOpen}>
      <canvas ref={canvas} />
    </button>
  );
}
