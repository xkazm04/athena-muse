// The round tree in a window: two canvases that the stage draws, the names of the areas round it, a tip where one points,
// and the hand, the wheel and the keys that go over it. Nothing here is rendered for a picture while something moves.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { useColors } from "./colors";
import type { AboveDesign, AbovePlace, Lit, Tone } from "./design";
import { NAMES_FROM } from "./labels";
import type { Light } from "./light";
import { heldBy, paintHere, paintTree, type Box, type Tied } from "./paint";
import { branchesOf, growing, planOf } from "./plan";
import { ALL, around, frameOf, reachOf, ringOf, spotAt, whoseOf, type Eye, type Named, type Point, type Ring as Laid } from "./round";
import { useSame } from "./same";
import type { Model, Stage } from "./stage";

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
  stage: Stage;
  ring: Laid;
  hues: Readonly<Record<string, number>>;
  /** Where the person stands on the map. */
  at: string | null;
  lit: readonly Lit[];
  /** The light of something new; `arrive` names the thing, and the light runs out anew for each. */
  light: Light | null;
  arrive: string | null;
  focus: string | null;
  next: string | null;
  seen: ReadonlySet<string>;
  /** Named beside the ring while the areas keep their names. */
  leads: readonly Lead[] | undefined;
  told: (id: string) => Told | null;
  tied: (id: string) => readonly Tied[];
  /** One line under a pointed place's words about what it is tied to. */
  tiedLine: (id: string) => string | null;
  /** Where words stand over the tree, in px of this window; what they take beside it, now and while one is read. */
  keep: readonly Box[];
  beside: { left: number; right: number };
  words: { left: number; right: number };
  note: { w: number; h: number };
  /** How many places wait for the person, by area. */
  waits: ReadonlyMap<string, number>;
  onPress: (id: string) => void;
  /** A press beside every place. */
  onBeside: () => void;
  /** Space: on to the next, or back with Shift. */
  onNext?: (by: 1 | -1) => void;
  /** Escape: true when it was this view's. */
  onEscape: () => boolean;
  /** A hand moved it: the wheel, a pull, a press or a key. */
  onHand: () => void;
  insets: Insets;
  children?: ReactNode;
}

const NO_BOXES: readonly Box[] = [];
/** What the stage moves about begins at the window's own corner, whichever way one reads. */
export const MOVED: CSSProperties = { left: 0 };
const DRAG = 5;
/** More than this many lit names are a wall and no answer: then they are only lit. */
const NAMED = 26;
const LINE = { area: 27, lit: 24 };
const TONES: Record<Tone, "you" | "bad" | "cool" | "hot"> = { you: "you", bad: "bad", cool: "cool", soft: "hot" };

export function stateOf(p: AbovePlace): string {
  return t(p.state === "open" ? "lab.above.open" : p.state === "draft" ? "lab.above.draft" : p.state === "empty" ? "lab.above.empty" : "lab.above.kept");
}
const whole = (whose: string, name: string) => t("lab.above.of", { whose, name });
/** Said whole where the name alone is nobody's. */
export function fullName(ring: Laid, id: string): string {
  const [name, whose] = [ring.places.get(id)!.name, whoseOf(ring, id)];
  return whose ? whole(whose, name) : name;
}

export function Ring(p: RingProps) {
  const { stage, ring, hues, at, lit, light, arrive, focus, next, seen, keep, beside, words, note, insets } = p;
  const now = useRef(p);
  now.current = p;
  const root = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLCanvasElement>(null);
  const above = useRef<HTMLCanvasElement>(null);
  const face = useRef<HTMLElement>(null);
  const colors = useColors(root);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [round, setRound] = useState(NO_BOXES);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    stage.mount(below.current, above.current);
    const read = () => {
      setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
      stage.touch();
    };
    read();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    try {
      // told as well when the window goes to a screen with finer dots
      watch?.observe(el, { box: "device-pixel-content-box" });
    } catch {
      watch?.observe(el);
    }
    return () => {
      watch?.disconnect();
      stage.stop();
    };
  }, [stage]);

  const reach = useMemo(() => reachOf(ring), [ring]);
  const frame = useMemo(() => frameOf(size, insets, reach, beside), [size, insets, reach, beside]);
  const shades = useMemo(() => new Map(colors ? lit.filter((l) => ring.places.has(l.id)).map((l) => [l.id, colors[TONES[l.tone ?? "you"]]]) : []), [lit, colors, ring]);
  const letters = useMemo(() => (colors && face.current ? parseFloat(getComputedStyle(face.current).fontSize) || 15 : 15), [colors]);
  useLayoutEffect(() => {
    const model: Model = { ring, hues, colors, frame, size, insets, light, focus, next, seen, lit: shades, at, keep, words, round, note, letters, whole };
    stage.tied = now.current.tied;
    stage.set(model);
  }, [stage, ring, hues, colors, frame, size, insets, light, focus, next, seen, shades, at, keep, words, round, note, letters]);
  useLayoutEffect(() => {
    if (arrive) stage.shine(now.current.light?.reach ?? 0);
  }, [stage, arrive]);

  // ---------- the hand ----------
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // a wheel the window has not heard of itself would scroll the page
    const wheel = (e: globalThis.WheelEvent) => {
      if (!(e.target instanceof Element) || e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      now.current.onHand();
      const r = el.getBoundingClientRect();
      stage.wheel(Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.008 : 0.0016)), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [stage]);
  const inside = (e: PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const drag = useRef<{ x: number; y: number; eye: Eye; moved: boolean } | null>(null);
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    p.onHand();
    drag.current = { ...inside(e), eye: stage.eye, moved: false };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const at = inside(e);
    const d = drag.current;
    if (!d) return stage.point(stage.under(at.x, at.y));
    if (!d.moved && Math.hypot(at.x - d.x, at.y - d.y) < DRAG) return;
    d.moved = true;
    stage.point(null);
    stage.pull(d.eye, at.x - d.x, at.y - d.y);
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const at = inside(e);
    const id = stage.under(at.x, at.y);
    if (id) p.onPress(id);
    else p.onBeside();
  };
  /** Along the ring, inwards and outwards; what is reached is told as if it was pointed at. */
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape" && p.onEscape()) {
      e.preventDefault();
      return e.stopPropagation();
    }
    if (e.target !== e.currentTarget) return;
    const from = stage.over ?? focus ?? at ?? ring.middle;
    const up = ring.places.get(from)?.up;
    const row = up ? ring.kids.get(up)! : [from];
    const to: Record<string, () => string | undefined> = {
      ArrowRight: () => row[(row.indexOf(from) + 1) % row.length],
      ArrowLeft: () => row[(row.indexOf(from) - 1 + row.length) % row.length],
      ArrowDown: () => ring.kids.get(from)?.[0],
      ArrowUp: () => up ?? undefined,
    };
    const step = to[e.key];
    if (step || [" ", "Enter", "+", "=", "-", "0"].includes(e.key)) p.onHand();
    if (step) {
      e.preventDefault();
      const id = step() ?? from;
      stage.point(id);
      return stage.keyed(id);
    }
    if (e.key === " " && p.onNext) {
      e.preventDefault();
      stage.point(null);
      return p.onNext(e.shiftKey ? -1 : 1);
    }
    if (e.key === "Enter" && stage.over) return p.onPress(stage.over);
    if (e.key === "+" || e.key === "=") return stage.zoom(1.5, stage.spot(from));
    if (e.key === "-") return stage.zoom(1 / 1.5);
    if (e.key === "0") return stage.go(ALL);
  };
  const quit = () => {
    stage.point(null);
    stage.keyed(null);
  };

  return (
    <div
      ref={root}
      className="lm-above-ring"
      tabIndex={0}
      role="application"
      aria-label={t("lab.above.ring", { name: ring.places.get(ring.middle)!.name, n: ring.places.size - 1 })}
      onKeyDown={key}
      onFocus={(e) => e.target === e.currentTarget && e.currentTarget.matches(":focus-visible") && stage.keyed(focus ?? at ?? ring.middle)}
      onBlur={quit}
    >
      <i ref={face} className="lm-above-letters" aria-hidden="true" />
      <canvas ref={below} />
      <canvas ref={above} data-above="" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} onPointerLeave={() => !drag.current && stage.point(null)} />
      <Names stage={stage} ring={ring} lit={lit} leads={p.leads} hues={hues} waits={p.waits} insets={insets} size={size} frame={frame} onPress={p.onPress} onRound={setRound} />
      {p.children}
      <Tip stage={stage} ring={ring} focus={focus} size={size} given={now} hand={above} />
    </div>
  );
}

interface Row {
  id: string;
  a: number;
  tone: Tone | "new" | null;
}
interface NamesProps extends Pick<RingProps, "stage" | "ring" | "lit" | "leads" | "hues" | "waits" | "insets" | "onPress"> {
  size: { w: number; h: number };
  frame: ReturnType<typeof frameOf>;
  /** Where they stand, for the names on the tree to give way. */
  onRound: (all: readonly Box[]) => void;
}

/** The areas by name round the ring. What is lit is named in their place; what something new clashes with is named beside
 *  them. They stand on one sheet, and going nearer it goes with the tree and fades: from there on the tree says its names. */
const Names = memo(function Names({ stage, ring, lit, leads, hues, waits, insets, size, frame, onPress, onRound }: NamesProps) {
  const press = useRef(onPress);
  press.current = onPress;
  const { rows, rim } = useMemo(() => {
    const named = (leads ?? lit.map((l): Lead => ({ id: l.id, tone: l.tone ?? "you" }))).filter((l) => ring.seats.has(l.id));
    const few = named.length > 0 && named.length <= NAMED;
    const told = new Set(few ? named.map((l) => l.id) : []);
    const areas = leads || !few ? ring.areas.filter((id) => !told.has(id)).map((id): Row => ({ id, tone: null, a: (ring.seats.get(id)!.from + ring.seats.get(id)!.to) / 2 })) : [];
    return { rows: [...areas, ...(few ? named.map((l): Row => ({ id: l.id, tone: l.tone, a: ring.seats.get(l.id)!.a })) : [])], rim: few };
  }, [leads, lit, ring]);
  const sheet = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  // where each stands while all of it is seen, once its letters are measured
  const [at, setAt] = useState<readonly Named[]>([]);
  useLayoutEffect(() => {
    const el = words.current;
    if (!el || !size.w) return;
    const wide = new Map([...el.children].map((c) => [(c as HTMLElement).dataset["of"]!, (c as HTMLElement).scrollWidth]));
    const room = { top: insets.top + 4, bottom: size.h - insets.bottom - 4, left: insets.left + 10, right: size.w - insets.right - 10 };
    const all = [...ring.seats.values()].map((s) => spotAt(s, ring.deep, frame, ALL));
    // nor on the rings round what is marked
    for (const n of rows) {
      const r = n.tone === "new" ? 24 : n.tone ? 14 : 0;
      const at = spotAt(ring.seats.get(n.id)!, ring.deep, frame, ALL);
      if (r) for (let i = 0; i < 12; i++) all.push({ x: at.x + Math.cos((i / 6) * Math.PI) * r, y: at.y + Math.sin((i / 6) * Math.PI) * r });
    }
    const line = rim && rows.every((r) => r.tone) ? LINE.lit : LINE.area;
    const got = around(rows.map((n) => ({ id: n.id, a: n.a, w: wide.get(n.id) ?? 80, rim: !!n.tone, ...(rim && n.tone ? { from: spotAt(ring.seats.get(n.id)!, ring.deep, frame, ALL) } : {}) })), all, frame, room, line, rim);
    setAt(got);
    onRound(got.map((n) => ({ x: n.left ? n.x - (wide.get(n.id) ?? 80) : n.x, y: n.y - line / 2, w: wide.get(n.id) ?? 80, h: line })));
  }, [rows, rim, ring, frame, size, insets, onRound]);
  useLayoutEffect(
    () =>
      stage.watch(() => {
        const el = sheet.current;
        if (!el) return;
        const { frame: f, eye } = stage.window();
        const clear = eye.z >= NAMES_FROM ? 0 : 1 - Math.max(0, eye.z - 1.02) / (NAMES_FROM - 1.02);
        el.style.visibility = clear ? "" : "hidden";
        if (!clear) return;
        el.style.opacity = String(clear);
        const k = (eye.z * f.r) / frame.r;
        el.style.transform = eye.z === 1 && f === frame ? "" : `translate(${f.cx + eye.x - frame.cx * k}px, ${f.cy + eye.y - frame.cy * k}px) scale(${k})`;
      }),
    [stage, frame],
  );
  const stand = useMemo(() => new Map(at.map((n) => [n.id, n])), [at]);
  const spots = useMemo(() => new Map(rows.filter((r) => r.tone).map((r): [string, Point] => [r.id, spotAt(ring.seats.get(r.id)!, ring.deep, frame, ALL)])), [rows, ring, frame]);
  return (
    <div ref={sheet} className="lm-above-round">
      {rim ? (
        <svg className="lm-above-leads" aria-hidden="true">
          {rows.map((l) => {
            const [n, from] = [stand.get(l.id), spots.get(l.id)];
            if (!n || !from) return null;
            // from the rim of its mark, not from its middle
            const [tx, ty] = [n.x + (n.left ? 5 : -5), n.y];
            const far = Math.hypot(tx - from.x, ty - from.y) || 1;
            const off = Math.min(far, l.tone === "bad" ? 16 : l.tone === "new" ? 26 : 9) / far;
            return <line key={l.id} data-tone={l.tone} x1={from.x + (tx - from.x) * off} y1={from.y + (ty - from.y) * off} x2={tx} y2={ty} />;
          })}
        </svg>
      ) : null}
      <div ref={words}>
        {rows.map(({ id, tone }) => {
          const n = stand.get(id);
          const style = { ...(n ? { top: n.y, ...(n.left ? { right: size.w - n.x, maxWidth: n.x - 10 } : { left: n.x, maxWidth: size.w - n.x - 10 }) } : { visibility: "hidden" }), "--lm-hue": hues[id] ?? 200 };
          const wait = tone ? 0 : (waits.get(id) ?? 0);
          return (
            <button key={id} type="button" className="lm-above-name" data-of={id} data-area={tone ? undefined : ""} data-area-hue={tone ? undefined : ""} data-tone={tone ?? undefined} dir="auto" title={wait ? t("lab.above.waits", { n: wait }) : undefined} style={style as CSSProperties} onClick={() => (tone ? press.current(id) : stage.area(id))}>
              {tone ? fullName(ring, id) : ring.places.get(id)!.name}
              {wait ? <i>{wait}</i> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
});

interface TipProps {
  stage: Stage;
  ring: Laid;
  focus: string | null;
  size: { w: number; h: number };
  given: { readonly current: RingProps };
  hand: { readonly current: HTMLCanvasElement | null };
}
/** The pointed place: whose it is, its name, its words. Only this is rendered while the pointer goes over the tree. */
const Tip = memo(function Tip({ stage, ring, focus, size, given, hand }: TipProps) {
  const [over, setOver] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    stage.onOver = (id) => {
      setOver(id);
      if (hand.current) hand.current.style.cursor = id ? "pointer" : "";
    };
    return () => void (stage.onOver = () => undefined);
  }, [stage, hand]);
  const id = over === focus ? null : over;
  const place = id ? ring.places.get(id) : undefined;
  useLayoutEffect(
    () =>
      stage.watch(() => {
        const [el, p] = [root.current, id ? stage.spot(id) : null];
        if (!el || !p) return;
        const [left, high] = [p.x > size.w / 2, p.y > size.h * 0.6];
        el.style.transform = `translate(${left ? p.x - 18 : p.x + 18}px, ${high ? p.y - 14 : p.y + 14}px) translate(${left ? "-100%" : "0"}, ${high ? "-100%" : "0"})`;
      }),
    [stage, id, size],
  );
  const up = place?.up ? ring.places.get(place.up) : undefined;
  const said = place && id ? given.current.told(id) : null;
  const rests = place && id ? given.current.tiedLine(id) : null;
  return (
    <div ref={root} className="lm-above-tip" style={MOVED} role="status" hidden={!place} data-told={said?.tone}>
      {place ? (
        <>
          {said ? <em data-kind={said.tone}>{said.kind}</em> : up && up.up !== null ? <small dir="auto">{up.name}</small> : null}
          <b dir="auto">{said ? fullName(ring, id!) : place.name}</b>
          {said ? <p data-why="" dir="auto">{said.why}</p> : place.text ? <p dir="auto">{place.text}</p> : null}
          {rests ? <small data-rests="" dir="auto">{rests}</small> : null}
          {said || place.state === "kept" ? null : <em data-state={place.state}>{stateOf(place)}</em>}
        </>
      ) : null}
    </div>
  );
});

/** The same ring, small, in a corner of the map: where one stands in all of it. */
export function MiniRing({ design, at, onOpen, className, style }: { design: AboveDesign; at: string | null; onOpen: () => void; className?: string; style?: CSSProperties }) {
  const root = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useColors(root);
  const shown = useSame(design);
  const plan = useMemo(() => planOf(ringOf(shown)), [shown]);
  const was = useRef<Laid | null>(null);
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors || !el.clientWidth) return;
    const ratio = window.devicePixelRatio || 1;
    const w = el.clientWidth;
    if (el.width !== Math.round(w * ratio)) el.width = el.height = Math.round(w * ratio);
    const v = heldBy({ cx: w / 2, cy: w / 2, r: w / 2 - 7 }, ALL, { w, h: w }, ratio, true);
    const draw = () => {
      paintTree(pen, v, branchesOf(plan, { colors, hues: shown.hues, lit: new Map(), marks: null, small: true }));
      paintHere(pen, v, plan, at, null, colors);
    };
    const before = was.current;
    was.current = plan.ring;
    if (!before || before === plan.ring || motionStilled()) return draw();
    // a design that changed grows from what it was
    const step = growing(plan, before);
    let [from, raf] = [0, 0];
    const go = (time: number) => {
      from ||= time;
      const u = Math.min(1, (time - from) / 800);
      step(1 - (1 - u) ** 3);
      draw();
      if (u < 1) raf = requestAnimationFrame(go);
    };
    step(0);
    draw();
    raf = requestAnimationFrame(go);
    return () => {
      cancelAnimationFrame(raf);
      step(1);
    };
  }, [plan, shown.hues, colors, at]);
  return (
    <button ref={root} type="button" className={`lm-above-mini ${className ?? ""}`} style={style} aria-label={t("lab.above.mini")} title={t("lab.above.mini")} onClick={onOpen}>
      <canvas ref={canvas} />
    </button>
  );
}
