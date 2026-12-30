// The round tree in a window: the light runs out once, a touched place that is
// pressed is flown to and stands beside free room, the areas keep their names while the clashes are named too, and a pointed
// place says why it is touched and what it rests on.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { useColors } from "./colors";
import type { AboveDesign, AbovePlace, Lit, Tone } from "./design";
import { ALL, around, between, eyeOn, held, nearer, ringOf, spotAt, underOf, type Eye, type Frame, type Named, type Point, type Ring as Laid, type Seat } from "./round";
import { eyeAt, zoomAt } from "./light";
import { NAMES_FROM, paint, type Box, type Glow, type Tied } from "./paint";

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
  /** Goes to one place: it stands a little beside the middle of the window, with room for what is said of it on its outer side. */
  near: (id: string) => void;
  eye: () => Eye;
  goTo: (eye: Eye) => void;
}
/** A name beside the ring with a line to its place. */
export interface Lead {
  id: string;
  tone: Tone | "new";
}
/** What a pointed place says beside its name. */
export interface Told {
  tone: "bad" | "you" | "cool" | "new";
  kind: string;
  why: string;
}
export interface RingProps {
  design: AboveDesign;
  /** Where the person stands on the map. */
  at: string | null;
  lit?: readonly Lit[];
  /** The light of something new, as it stands; `arrive` names the thing, and the light runs out anew for each. */
  glow?: Omit<Glow, "came"> | null;
  arrive?: string | null;
  /** How far the light goes, in steps. */
  reach?: number;
  /** Named beside the ring while the areas keep their names. */
  leads?: readonly Lead[];
  told?: (id: string) => Told | null;
  tied?: (id: string) => readonly Tied[];
  /** One line under a pointed place's words about what it is tied to. */
  tiedLine?: (id: string) => string | null;
  /** Where words stand over the tree, in px of this window. */
  keep?: readonly Box[];
  onPress: (id: string) => void;
  /** A press beside every place. */
  onBeside?: () => void;
  /** Space: on to the next, or back with Shift. Escape, when it returns true, was this view's. */
  onNext?: (by: 1 | -1) => void;
  onEscape?: () => boolean;
  /** A hand moved it: the wheel, a pull, a press or a key. */
  onHand?: () => void;
  insets: Insets;
  hands?: Ref<RingHands>;
  children?: (view: RingView) => ReactNode;
}

const NO_LIT: readonly Lit[] = [];
const NO_TIES: readonly Tied[] = [];
const NO_BOXES: readonly Box[] = [];
/** Px a note beside the place one reads takes at most, and how far from the place it begins. */
export const NOTE = { w: 400, h: 230, gap: 30 };
/** Px round a place in which the pointer means it. */
const REACH = 16;
const DRAG = 5;
const FLIES = 420;
const GROWS = 800;
/** More than this many lit names are a wall and no answer: then they are only lit. */
export const NAMED = 26;
/** From one place to the next, across the tree. */
const GLIDES = 620;
/** The light from where it begins to the furthest it touches. */
const RUNS = 1500;
/** Px left free beside the ring for the names round it. */
const ASIDE = 170;
const RIM = 24;
const LINE = { area: 26, lit: 23 };

const eased = (u: number) => 1 - (1 - u) ** 3;
const both = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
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

export function Ring({ design, at, lit = NO_LIT, glow = null, arrive = null, reach = 0, leads, told, tied, tiedLine, keep, onPress, onBeside, onNext, onEscape, onHand, insets, hands, children }: RingProps) {
  const byHand = useRef(onHand);
  byHand.current = onHand;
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

  // ---------- the light runs out ----------
  const [came, setCame] = useState(() => (arrive && !motionStilled() ? 0 : Infinity));
  const [seen, setSeen] = useState(arrive);
  if (seen !== arrive) {
    setSeen(arrive);
    setCame(arrive && !motionStilled() ? 0 : Infinity);
  }
  const runs = useSteps();
  useEffect(() => {
    if (!arrive) return;
    runs(RUNS, (u) => setCame(u >= 1 ? Infinity : u * (reach + 1.6)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each new thing
  }, [arrive]);

  // ---------- going nearer ----------
  const now = useRef({ eye, frame, ring, size, insets });
  now.current = { eye, frame, ring, size, insets };
  const fly = useCallback((to: Eye, ms = FLIES) => {
    const from = now.current.eye;
    const ease = ms === FLIES ? eased : both;
    steps(ms, (u) => {
      const s = ease(u);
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
    near: (id) => {
      const { ring, frame, size, insets: i, eye } = now.current;
      const seat = ring.seats.get(id);
      if (!seat) return;
      const aside = Math.min(200, (size.w - i.left - i.right) * 0.15) * (Math.cos(seat.a) < 0 ? 1 : -1);
      const to = eyeAt(ring, id, frame, { x: frame.cx + aside, y: frame.cy }, zoomAt(ring, id, frame));
      if (to) fly(to, eye.z > 1.5 ? GLIDES : FLIES + 80);
    },
    eye: () => now.current.eye,
    goTo: (to) => fly(to, GLIDES),
  }), [fly]);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // a wheel the window has not heard of itself would scroll the page
    const wheel = (e: globalThis.WheelEvent) => {
      if (!(e.target instanceof Element) || e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      byHand.current?.();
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
  const ties = useMemo(() => (over && tied ? tied(over) : NO_TIES), [over, tied]);
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors || !size.w || !size.h) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const letters = parseFloat(getComputedStyle(face.current!).fontSize) || 15;
    // the note of the place one reads lies beside it: names give way to it too
    const read = glow?.focus ? seats.get(glow.focus) : undefined;
    const beside = read ? spotAt(read, ring.deep, frame, eye) : null;
    const boxes = beside && read ? [...(keep ?? NO_BOXES), { x: Math.cos(read.a) < 0 ? beside.x - NOTE.gap - NOTE.w : beside.x + NOTE.gap, y: beside.y - NOTE.h / 2, w: NOTE.w, h: NOTE.h }] : keep;
    spots.current = paint(pen, { ring, seats, hues: design.hues, frame, eye, colors, lit: shades, glow: glow ? { ...glow, came } : null, ties, keep: boxes, at, over, size, letters });
  }, [ring, seats, design.hues, frame, eye, colors, shades, glow, came, ties, keep, at, over, size]);

  // ---------- the hand ----------
  const near = (x: number, y: number): string | null => {
    let [found, least] = [null as string | null, REACH];
    for (const [id, p] of spots.current) {
      // what the new thing touches is meant before a neighbour that lies as near
      const far = Math.hypot(p.x - x, p.y - y) - (glow?.marks.has(id) ? 5 : 0);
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
    onHand?.();
    drag.current = { ...inside(e), eye, moved: false };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const at = inside(e);
    const d = drag.current;
    if (!d) return setOver(near(at.x, at.y));
    if (!d.moved && Math.hypot(at.x - d.x, at.y - d.y) < DRAG) return;
    d.moved = true;
    setOver(null);
    steps(0, () => undefined);
    setEye(held({ ...d.eye, x: d.eye.x + at.x - d.x, y: d.eye.y + at.y - d.y }, frame));
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const at = inside(e);
    const id = near(at.x, at.y);
    if (id) onPress(id);
    else onBeside?.();
  };
  /** Along the ring, inwards and outwards; what is reached is told as if it was pointed at. */
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape" && onEscape?.()) {
      e.preventDefault();
      return e.stopPropagation();
    }
    if (e.target !== e.currentTarget) return;
    const from = over ?? glow?.focus ?? at ?? ring.middle;
    const up = ring.places.get(from)?.up;
    const row = up ? ring.kids.get(up)! : [from];
    const to: Record<string, () => string | undefined> = {
      ArrowRight: () => row[(row.indexOf(from) + 1) % row.length],
      ArrowLeft: () => row[(row.indexOf(from) - 1 + row.length) % row.length],
      ArrowDown: () => ring.kids.get(from)?.[0],
      ArrowUp: () => up ?? undefined,
    };
    const step = to[e.key];
    if (step || [" ", "Enter", "+", "=", "-", "0"].includes(e.key)) onHand?.();
    if (step) {
      e.preventDefault();
      return setOver(step() ?? from);
    }
    if (e.key === " " && onNext) {
      e.preventDefault();
      setOver(null);
      return onNext(e.shiftKey ? -1 : 1);
    }
    if (e.key === "Enter" && over) return onPress(over);
    if (e.key === "+" || e.key === "=") return fly(nearer(eye, frame, spots.current.get(from) ?? { x: frame.cx, y: frame.cy }, 1.5));
    if (e.key === "-") return fly(nearer(eye, frame, { x: frame.cx, y: frame.cy }, 1 / 1.5));
    if (e.key === "0") return fly(ALL);
  };

  const view: RingView = { ring, seats, frame, eye, size, spot: (id) => (seats.has(id) ? spotAt(seats.get(id)!, ring.deep, frame, eye) : null) };
  const area = (id: string) => fly(eyeOn(ring, underOf(ring, id), frame, { w: (size.w - insets.left - insets.right) * 0.7, h: (size.h - insets.top - insets.bottom) * 0.8 }));
  return (
    <div ref={root} className="lm-above-ring" tabIndex={0} role="application" aria-label={t("lab.above.ring", { name: ring.places.get(ring.middle)!.name, n: ring.places.size - 1 })} onKeyDown={key} onBlur={() => setOver(null)}>
      <i ref={face} className="lm-above-letters" aria-hidden="true" />
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} onPointerLeave={() => !drag.current && setOver(null)} data-over={over ? "" : undefined} />
      <Names view={view} lit={lit} leads={leads} hues={design.hues} insets={insets} onPress={onPress} onArea={area} />
      {children?.(view)}
      <Tip view={view} id={over === glow?.focus ? null : over} told={told} line={tiedLine} />
    </div>
  );
}

interface Row {
  id: string;
  a: number;
  tone: Tone | "new" | null;
}

/** The areas by name round the ring. What is lit is named in their place; what something new clashes with is named beside them. */
function Names({ view, lit, leads, hues, insets, onPress, onArea }: { view: RingView; lit: readonly Lit[]; leads: readonly Lead[] | undefined; hues: Readonly<Record<string, number>>; insets: Insets; onPress: (id: string) => void; onArea: (id: string) => void }) {
  const { ring, seats, eye, size, spot, frame } = view;
  const { rows, rim } = useMemo(() => {
    const named = (leads ?? lit.map((l): Lead => ({ id: l.id, tone: l.tone ?? "you" }))).filter((l) => ring.seats.has(l.id));
    const few = named.length > 0 && named.length <= NAMED;
    const told = new Set(few ? named.map((l) => l.id) : []);
    const areas = leads || !few ? ring.areas.filter((id) => !told.has(id)).map((id): Row => ({ id, tone: null, a: (ring.seats.get(id)!.from + ring.seats.get(id)!.to) / 2 })) : [];
    return { rows: [...areas, ...(few ? named.map((l): Row => ({ id: l.id, tone: l.tone, a: ring.seats.get(l.id)!.a })) : [])], rim: few };
  }, [leads, lit, ring]);
  const words = useRef<HTMLDivElement>(null);
  // where each stands while all of it is seen, once its letters are measured; nearer, they go apart with the ring
  const [at, setAt] = useState<readonly Named[]>([]);
  useLayoutEffect(() => {
    const el = words.current;
    if (!el || !size.w) return;
    const wide = new Map([...el.children].map((c) => [(c as HTMLElement).dataset["of"]!, (c as HTMLElement).scrollWidth]));
    const room = { top: insets.top + 4, bottom: size.h - insets.bottom - 4, left: insets.left + 10, right: size.w - insets.right - 10 };
    const all = [...ring.seats.values()].map((s) => spotAt(s, ring.deep, frame, ALL));
    setAt(around(rows.map((n) => ({ id: n.id, a: n.a, w: wide.get(n.id) ?? 80 })), all, frame, room, rim && rows.every((r) => r.tone) ? LINE.lit : LINE.area, rim));
  }, [rows, rim, ring, frame, size, insets]);
  const stand = new Map(at.map((n) => [n.id, { ...n, x: frame.cx + eye.x + (n.x - frame.cx) * eye.z, y: frame.cy + eye.y + (n.y - frame.cy) * eye.z }]));
  const hidden = eye.z >= NAMES_FROM;
  return (
    <>
      {rim && !hidden ? (
        <svg className="lm-above-leads" aria-hidden="true">
          {rows.map((l) => {
            const [n, from] = [stand.get(l.id), l.tone && seats.has(l.id) ? spot(l.id) : null];
            return n && from ? <line key={l.id} data-tone={l.tone} x1={from.x} y1={from.y} x2={n.x + (n.left ? 5 : -5)} y2={n.y} /> : null;
          })}
        </svg>
      ) : null}
      <div ref={words} hidden={hidden}>
        {rows.map(({ id, tone }) => {
          const n = stand.get(id);
          const style = { ...(n ? { top: n.y, ...(n.left ? { right: size.w - n.x, maxWidth: n.x - 10 } : { left: n.x, maxWidth: size.w - n.x - 10 }) } : { visibility: "hidden" }), "--lm-hue": hues[id] ?? 200 };
          return (
            <button key={id} type="button" className="lm-above-name" data-of={id} data-area={tone ? undefined : ""} data-area-hue={tone ? undefined : ""} data-tone={tone ?? undefined} dir="auto" style={style as CSSProperties} onClick={() => (tone ? onPress(id) : onArea(id))}>
              {tone ? fullName(ring, id) : ring.places.get(id)!.name}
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

function Tip({ view, id, told, line }: { view: RingView; id: string | null; told: RingProps["told"]; line: RingProps["tiedLine"] }) {
  const p = id ? view.spot(id) : null;
  const place = id ? view.ring.places.get(id) : undefined;
  const up = place?.up ? view.ring.places.get(place.up) : undefined;
  const said = id ? (told?.(id) ?? null) : null;
  const rests = id ? (line?.(id) ?? null) : null;
  const [left, high] = [!!p && p.x > view.size.w / 2, !!p && p.y > view.size.h * 0.6];
  return (
    <div className="lm-above-tip" role="status" hidden={!place} data-told={said?.tone} style={p ? { ...(left ? { right: view.size.w - p.x + 18 } : { left: p.x + 18 }), ...(high ? { bottom: view.size.h - p.y + 14 } : { top: p.y + 14 }) } : undefined}>
      {place ? (
        <>
          {said ? <em data-kind={said.tone}>{said.kind}</em> : up && up.up !== null ? <small dir="auto">{up.name}</small> : null}
          <b dir="auto">{place.name}</b>
          {said ? <p data-why="" dir="auto">{said.why}</p> : place.text ? <p dir="auto">{place.text}</p> : null}
          {rests ? <small data-rests="" dir="auto">{rests}</small> : null}
          {said || place.state === "kept" ? null : <em data-state={place.state}>{stateOf(place)}</em>}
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
