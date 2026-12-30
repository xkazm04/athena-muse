// The window on the round tree, grown from ../../Ring.tsx: the same hand, wheel and keys. More here: the tree is as large as what it
// takes of its circle allows, it turns, light runs over it, and one clock moves all of that, so that a frame is drawn once.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { motionStilled } from "../../../../../ui/look";
import type { Insets } from "../../../../canvas/types";
import { t } from "../../../../locale/t";
import { useColors } from "../../colors";
import { around, between, type Frame, type Named, type Point, type Ring as Laid, type Seat } from "../../round";
import { ALL, footOf, frameOf, held, isAll, nearer, readAt, seenFrom, shorter, spotAt, type Eye, type Reading } from "./eye";
import type { Light } from "./light";
import { NAMES_FROM, paint, type Mark } from "./paint";

export interface Label {
  id: string;
  text: string;
  /** Said after it, small. */
  sub?: string;
  kind: "area" | "clash" | "source" | "you" | "soft" | "cool";
  quiet?: boolean;
}
export interface Look {
  ids: readonly string[];
  /** An area with all that is in it, or a few places to read about. */
  whole?: boolean;
}
export interface View {
  eye: Eye;
  /** Where the eye is going to. */
  goal: Eye;
  frame: Frame;
  size: { w: number; h: number };
  reading: Reading;
  /** Px of the letters one reads. */
  letters: number;
  spot: (id: string) => Point | null;
}
export interface Hands {
  home: () => void;
  look: (ids: readonly string[]) => void;
  zoom: (by: number) => void;
}
export interface RingProps {
  ring: Laid;
  hues: Readonly<Record<string, number>>;
  at: string | null;
  over: string | null;
  onOver: (id: string | null) => void;
  marks: ReadonlyMap<string, Mark>;
  /** All that is touched, and what is looked at now. `key` new: it runs again. */
  light: { key: string; light: Light } | null;
  ray: { key: string; light: Light } | null;
  only: ReadonlySet<string> | null;
  /** How far the rest of the tree steps back, 0 to 1. */
  hush: number;
  labels: readonly Label[];
  /** The labels stand round the whole circle, a line leads to each. */
  led: boolean;
  /** Only these say their names while one reads. */
  named: ReadonlySet<string> | null;
  within: string | null;
  look: Look | null;
  insets: Insets;
  /** Px at the end of the window that belong to words. */
  aside: number;
  onPress: (id: string) => void;
  onBeside: () => void;
  onHome: () => void;
  tip: (id: string) => ReactNode;
  hands?: Ref<Hands>;
  children?: (view: View) => ReactNode;
}

const REACH = 16;
/** Px a tip takes at most, with its gap. */
const TIP = 326;
const DRAG = 5;
const FLIES = 760;
const GROWS = 900;
/** Px left beside the ring for the names round it, and above and below it. */
const NAMES = 165;
const RIM = 30;
const LINE = { some: 29, lit: 25 };
/** A light that has come everywhere. */
export const DONE = 99;

const out = (u: number) => 1 - (1 - u) ** 3;
const inOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);
const mix = (a: number, b: number, s: number) => a + (b - a) * s;

/** One clock for all that moves: each move by its name, a new one of the same name takes the place of the old. */
function useClock(): { run: (name: string, ms: number, step: (u: number) => void, wait?: number) => void; stop: (name: string) => void } {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const moves = useRef(new Map<string, { from: number; ms: number; step: (u: number) => void }>());
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const go = useCallback((now: number) => {
    for (const [name, m] of [...moves.current]) {
      const u = Math.min(1, Math.max(0, (now - m.from) / m.ms));
      m.step(u);
      if (u >= 1) moves.current.delete(name);
    }
    tick();
    frame.current = moves.current.size ? requestAnimationFrame(go) : 0;
  }, []);
  return useMemo(() => ({
    run: (name, ms, step, wait = 0) => {
      if (motionStilled()) {
        moves.current.delete(name);
        step(1);
        return tick();
      }
      moves.current.set(name, { from: performance.now() + wait, ms, step });
      step(0);
      if (!frame.current) frame.current = requestAnimationFrame(go);
    },
    stop: (name) => {
      moves.current.delete(name);
      tick();
    },
  }), [go]);
}

export function Ring({ ring, hues, at, over, onOver, marks, light, ray, only, hush, labels, led, named, within, look, insets, aside, onPress, onBeside, onHome, tip, hands, children }: RingProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const face = useRef<HTMLElement>(null);
  const colors = useColors(root);
  const [size, setSize] = useState({ w: 0, h: 0, letters: 15 });
  const spots = useRef<ReadonlyMap<string, Point>>(new Map());
  const clock = useClock();
  const eye = useRef<Eye>(ALL);
  const goal = useRef<Eye>(ALL);
  const seats = useRef<{ was: Laid | null; now: Laid; at: ReadonlyMap<string, Seat> }>({ was: null, now: ring, at: ring.seats });
  const heads = useRef({ light: DONE, ray: DONE, hush });

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const letters = parseFloat(getComputedStyle(face.current!).fontSize) || 15;
      setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight && s.letters === letters ? s : { w: el.clientWidth, h: el.clientHeight, letters }));
    };
    read();
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    seen?.observe(el);
    return () => seen?.disconnect();
  }, [colors]);
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const frame = useMemo<Frame>(() => {
    const room = { left: insets.left + (rtl ? aside : 0), top: insets.top, w: size.w - insets.left - insets.right - aside, h: size.h - insets.top - insets.bottom };
    return frameOf(ring, room, NAMES, RIM);
  }, [ring, size, insets, aside, rtl]);
  const reading = useMemo<Reading>(() => {
    const foot = footOf(size.h, size.letters);
    const [top, bottom] = [insets.top + 14, size.h - insets.bottom - (aside ? foot.high + foot.lift : 14)];
    const end = aside ? aside + 34 : Math.min(250, size.w * 0.2);
    return { x: rtl ? insets.left + end : size.w - insets.right - end, y: top + (bottom - top) * (aside ? 0.44 : 0.5), h: (size.h - insets.top - insets.bottom) * (aside ? 0.72 : 0.94), left: rtl };
  }, [size, insets, aside, rtl]);

  // ---------- what moves ----------
  const fly = useCallback((to: Eye) => {
    const from = eye.current;
    const end = to.z === 1 && to.x === 0 && to.y === 0 ? { ...to, a: shorter(0, from.a) } : to;
    goal.current = to;
    clock.run("eye", FLIES, (u) => {
      const s = inOut(u);
      eye.current = u >= 1 ? to : { x: mix(from.x, end.x, s), y: mix(from.y, end.y, s), z: mix(from.z, end.z, s), a: mix(from.a, end.a, s) };
    });
  }, [clock]);

  // a design that changed grows from what it was
  useLayoutEffect(() => {
    const had = seats.current;
    if (had.now === ring) return;
    seats.current = { was: had.now, now: ring, at: between(had.now, ring, 0) };
    clock.run("seats", GROWS, (u) => (seats.current = { ...seats.current, at: between(had.now, ring, out(u)) }));
  }, [ring, clock]);
  // another window, or another place to look at
  const last = useRef<{ frame: Frame; look: Look | null; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!size.w) return;
    const had = last.current;
    last.current = { frame, look, w: size.w, h: size.h };
    if (had?.frame === frame && had.look === look) return;
    if (had) eye.current = seenFrom(eye.current, had.frame, frame);
    const to = look ? readAt(ring, look.ids, frame, reading, eye.current, look.whole) : ALL;
    if (had?.w === size.w && had.h === size.h) return fly(to);
    goal.current = to;
    clock.run("eye", 1, () => (eye.current = to));
  }, [look, frame, reading, ring, size, fly, clock]);
  useLayoutEffect(() => {
    if (light) clock.run("light", 500 + light.light.end * 480, (u) => (heads.current.light = u >= 1 ? DONE : light.light.end * u * 1.1), 380);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it runs once for each new thing, not when a place is left out
  }, [light?.key, clock]);
  useLayoutEffect(() => {
    if (ray) clock.run("ray", 260 + ray.light.end * 190, (u) => (heads.current.ray = u >= 1 ? DONE : ray.light.end * u * 1.1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [ray?.key, clock]);
  useLayoutEffect(() => {
    const from = heads.current.hush;
    if (from !== hush) clock.run("hush", 420, (u) => (heads.current.hush = mix(from, hush, out(u))));
  }, [hush, clock]);

  const home = useCallback(() => {
    fly(ALL);
    onHome();
  }, [fly, onHome]);
  const now = useRef({ frame, ring, reading, home });
  now.current = { frame, ring, reading, home };
  useImperativeHandle(hands, () => ({
    home: () => fly(ALL),
    look: (ids) => fly(ids.length ? readAt(now.current.ring, ids, now.current.frame, now.current.reading, eye.current) : ALL),
    zoom: (by) => fly(nearer(eye.current, now.current.frame, { x: now.current.frame.cx, y: now.current.frame.cy }, by)),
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
      const { frame, home } = now.current;
      if (by < 1 && isAll(goal.current)) return;
      const to = nearer(eye.current, frame, { x: e.clientX - r.left, y: e.clientY - r.top }, by);
      if (to.z <= 1) return home();
      goal.current = eye.current = to;
      clock.stop("eye");
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [clock]);

  // ---------- the picture ----------
  const none = useMemo<ReadonlyMap<string, number>>(() => new Map(), []);
  const { current: see } = eye;
  const { light: lightAt, ray: rayAt, hush: hushed } = heads.current;
  const standing = seats.current.now === ring ? seats.current.at : ring.seats;
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors || !size.w || !size.h) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const rays = [...(light ? [{ light: light.light, head: lightAt, strong: only ? 0.22 : 1 }] : []), ...(ray ? [{ light: ray.light, head: rayAt, strong: 1 }] : [])];
    spots.current = paint(pen, { ring, seats: standing, hues, frame, eye: see, colors, marks, reach: light?.light.reach ?? none, head: lightAt, rays, only, hush: hushed, named, within, at, over, size, letters: size.letters });
  }, [ring, standing, hues, frame, see, colors, marks, light, ray, lightAt, rayAt, hushed, only, named, within, at, over, size, none]);

  // ---------- the hand ----------
  const near = (x: number, y: number): string | null => {
    let [found, least] = [null as string | null, REACH];
    for (const [id, p] of spots.current) {
      // what is touched is larger and lies on top
      const far = Math.hypot(p.x - x, p.y - y) - (marks.has(id) ? 5 : 0);
      if (far < least) [found, least] = [id, far];
    }
    return found;
  };
  const inside = (e: PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const drag = useRef<{ x: number; y: number; eye: Eye; moved: boolean } | null>(null);
  const point = (id: string | null) => id !== over && onOver(id);
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { ...inside(e), eye: eye.current, moved: false };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const p = inside(e);
    const d = drag.current;
    if (!d) return point(near(p.x, p.y));
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) < DRAG) return;
    if (d.eye.z <= 1.001) return;
    d.moved = true;
    point(null);
    goal.current = eye.current = held({ ...d.eye, x: d.eye.x + p.x - d.x, y: d.eye.y + p.y - d.y }, frame);
    clock.stop("eye");
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const p = inside(e);
    const id = near(p.x, p.y);
    if (id) onPress(id);
    else onBeside();
  };
  /** Along the ring, inwards and outwards; what is reached is told as if it was pointed at. */
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || e.defaultPrevented) return;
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
      return onOver(step() ?? from);
    }
    if (e.key === "Enter" && over) return onPress(over);
    if (e.key === "+" || e.key === "=") return fly(nearer(eye.current, frame, spots.current.get(from) ?? { x: frame.cx, y: frame.cy }, 1.5));
    if (e.key === "-") {
      const next = nearer(eye.current, frame, { x: frame.cx, y: frame.cy }, 1 / 1.5);
      return next.z <= 1 ? home() : fly(next);
    }
    if (e.key === "0") return home();
  };

  const view: View = { eye: see, goal: goal.current, frame, size, reading, letters: size.letters, spot: (id) => (standing.has(id) ? spotAt(standing.get(id)!, ring.deep, frame, see) : null) };
  return (
    <div ref={root} className="lm-above-ring" tabIndex={0} role="application" aria-label={t("lab.above.ring", { name: ring.places.get(ring.middle)!.name, n: ring.places.size - 1 })} onKeyDown={key} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onOver(null)}>
      <i ref={face} className="lm-above-letters" aria-hidden="true" />
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} onPointerLeave={() => !drag.current && point(null)} data-over={over ? "" : undefined} />
      <Names view={view} ring={ring} labels={labels} led={led} hues={hues} insets={insets} aside={aside} rtl={rtl} reach={light?.light.reach ?? none} head={lightAt} only={only} onOver={point} onPress={onPress} />
      {children?.(view)}
      <Tip view={view} id={over} wide={size.w - aside}>
        {over ? tip(over) : null}
      </Tip>
    </div>
  );
}

interface NamesProps {
  view: View;
  ring: Laid;
  labels: readonly Label[];
  led: boolean;
  hues: Readonly<Record<string, number>>;
  insets: Insets;
  aside: number;
  rtl: boolean;
  reach: ReadonlyMap<string, number>;
  head: number;
  only: ReadonlySet<string> | null;
  onOver: (id: string | null) => void;
  onPress: (id: string) => void;
}
/** The names round the ring while all of it is seen; they turn and go apart with it, and are gone where places say their own. */
function Names({ view, ring, labels, led, hues, insets, aside, rtl, reach, head, only, onOver, onPress }: NamesProps) {
  const { eye, size, spot, frame } = view;
  const words = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<readonly (Named & { tight: boolean })[]>([]);
  useLayoutEffect(() => {
    const el = words.current;
    if (!el || !size.w) return;
    const wide = new Map([...el.children].map((c) => [(c as HTMLElement).dataset["of"]!, (c as HTMLElement).scrollWidth]));
    const room = { top: insets.top + 4, bottom: size.h - insets.bottom - 4, left: insets.left + 10 + (rtl ? aside : 0), right: size.w - insets.right - 10 - (rtl ? 0 : aside) };
    const dots = [...ring.seats.values()].map((s) => spotAt(s, ring.deep, frame, ALL));
    const row = labels.map(({ id, kind }) => {
      const s = ring.seats.get(id)!;
      return { id, a: kind === "area" ? (s.from + s.to) / 2 : s.a, w: wide.get(id) ?? 80 };
    });
    // where a name and what is said after it do not both fit, the name does
    setAt(around(row, dots, frame, room, (led ? LINE.lit : LINE.some) * (view.letters / 15), led).map((n) => ({ ...n, tight: (n.left ? n.x - room.left : room.right - n.x) < (wide.get(n.id) ?? 0) })));
  }, [labels, led, ring, frame, size, view.letters, insets, aside, rtl]);
  const seen = Math.max(0, 1 - Math.max((eye.z - 1) / (NAMES_FROM - 1), Math.abs(eye.a) / 0.5));
  const [cos, sin] = [Math.cos(eye.a) * eye.z, Math.sin(eye.a) * eye.z];
  const stand = new Map(at.map((n) => {
    const [x, y] = [n.x - frame.cx, n.y - frame.cy];
    return [n.id, { ...n, x: frame.cx + eye.x + x * cos - y * sin, y: frame.cy + eye.y + x * sin + y * cos }];
  }));
  const lit = (l: Label) => l.kind === "area" || !reach.has(l.id) || head >= reach.get(l.id)!;
  return (
    <div className="lm-above-names" style={{ opacity: seen }} hidden={!seen}>
      <svg className="lm-above-leads" aria-hidden="true">
        {labels.map((l) => {
          const [n, from] = [stand.get(l.id), l.kind === "area" ? null : spot(l.id)];
          if (!n || !from || Math.hypot(n.x - from.x, n.y - from.y) < 24) return null;
          return <line key={l.id} data-kind={l.kind} data-lit={lit(l) ? "" : undefined} x1={from.x} y1={from.y} x2={n.x + (n.left ? 5 : -5)} y2={n.y} />;
        })}
      </svg>
      <div ref={words}>
        {labels.map((l) => {
          const n = stand.get(l.id);
          const style = { ...(n ? { top: n.y, ...(n.left ? { right: size.w - n.x, maxWidth: n.x - 10 } : { left: n.x, maxWidth: size.w - n.x - 10 }) } : { visibility: "hidden" }), "--lm-hue": hues[l.id] ?? 200 };
          return (
            <button
              key={l.id}
              type="button"
              className="lm-above-name"
              data-of={l.id}
              data-kind={l.kind}
              data-area={l.kind === "area" ? "" : undefined}
              data-area-hue={l.kind === "area" ? "" : undefined}
              data-quiet={l.quiet || (only && !only.has(l.id)) ? "" : undefined}
              data-lit={lit(l) ? "" : undefined}
              data-back={n && n.left !== rtl ? "" : undefined}
              data-tight={n?.tight ? "" : undefined}
              style={style as CSSProperties}
              onPointerEnter={() => onOver(l.id)}
              onPointerLeave={() => onOver(null)}
              onClick={() => onPress(l.id)}
            >
              <bdi>{l.text}</bdi>
              {l.sub ? <small dir="auto">{l.sub}</small> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** `wide`: px of the window that are the tree's; a tip does not lie on her words. */
function Tip({ view, id, wide, children }: { view: View; id: string | null; wide: number; children: ReactNode }) {
  const p = id ? view.spot(id) : null;
  const { w, h } = view.size;
  // outwards, where the window is free: it would hide what the light just reached
  const [from, to] = view.reading.left ? [w - wide, w] : [0, wide];
  const outwards = p ? p.x < view.frame.cx + view.eye.x : false;
  const fits = p ? (outwards ? p.x - from : to - p.x) > TIP : false;
  const [left, high] = [p ? (fits ? outwards : p.x - from > to - p.x) : false, !!p && p.y > h * 0.55];
  return (
    <div className="lm-above-tip" role="status" hidden={!children || !p} style={p ? { ...(left ? { right: w - p.x + 18 } : { left: p.x + 18 }), ...(high ? { bottom: Math.max(8, h - p.y + 14) } : { top: Math.max(8, p.y + 14) }) } : undefined}>
      {children}
    </div>
  );
}
