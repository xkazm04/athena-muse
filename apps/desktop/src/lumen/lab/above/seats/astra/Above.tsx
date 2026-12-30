// The same tree, with a second pass along the branches reached by the proposal.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { motionStilled } from "../../../../../ui/look";
import { useColors } from "../../colors";
import { withAdded, type AboveProps, type Tone } from "../../design";
import { ALL, between, eyeOn, held, nearer, ringOf, spotAt, underOf, type Eye, type Point } from "../../round";
import { paint, type Label } from "./paint";
import { lightOf, reviewOf, toggle, type Kind } from "./review";
import { Proposal, type Room, type Session } from "./Proposal";
import { Branch } from "./Branch";
import { Guide, Tip } from "./Guide";
import { w } from "./words";
import "../../above.css";
import "./astra.css";

const eased = (u: number) => 1 - (1 - u) ** 3;
const TONES: Record<Tone, "you" | "bad" | "cool" | "hot"> = { you: "you", bad: "bad", cool: "cool", soft: "hot" };

/** One step at a time towards 1, `ms` long; at once where nothing moves. */
function useSteps() {
  const run = useRef(0);
  useEffect(() => () => cancelAnimationFrame(run.current), []);
  return useCallback((ms: number, step: (s: number) => void) => {
    cancelAnimationFrame(run.current);
    if (ms === 0 || motionStilled()) return step(1);
    const from = performance.now();
    const go = (now: number) => {
      const u = Math.min(1, Math.max(0, (now - from) / ms));
      step(u);
      if (u < 1) run.current = requestAnimationFrame(go);
    };
    run.current = requestAnimationFrame(go);
  }, []);
}

export function Above(props: AboveProps) {
  return <div className="lm-above astra" role="region" aria-label={w.above}>
    <Tree key={JSON.stringify([props.design.id, props.impact?.id])} {...props} />
  </div>;
}

function Tree(props: AboveProps) {
  const { design, at, impact, insets, lit, onGo } = props;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const face = useRef<HTMLElement>(null);
  const colors = useColors(root);
  const original = useMemo(() => ringOf(design), [design]);
  const ring = useMemo(() => impact?.added.length ? ringOf(withAdded(design, impact.added)) : original, [design, original, impact]);
  const review = useMemo(() => impact ? reviewOf(impact, ring) : null, [impact, ring]);
  const light = useMemo(() => review?.source ? lightOf(ring, review.source.id, review.items.map(i => i.id)) : null, [ring, review]);
  const [preview, previewKind] = useState<Kind | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [omitted, setOmitted] = useState(new Set<string>());
  const [over, setOver] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<typeof lit | null>(null);
  const [eye, setEye] = useState<Eye>(ALL);
  const [busy, setBusy] = useState(false);
  const [area, setArea] = useState<string | null>(null);
  const [bookmark, setBookmark] = useState<string | null>(null);
  const [progress, setProgress] = useState(() => !impact || motionStilled() ? 1 : 0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const steps = useSteps();
  const grow = useSteps();
  const whole = eye.z === 1 && !busy;
  const spots = useRef<ReadonlyMap<string, Point>>(new Map());
  const labels = useRef<Label[]>([]);
  const widths = useRef(new Map<string, number>());
  useLayoutEffect(() => widths.current.clear(), [ring, colors]);
  const seats = useMemo(() => between(original, ring, eased(Math.min(1, progress * 1.35))), [original, ring, progress]);
  const current = picked && review ? review.byId.get(picked) ?? null : null;
  const selected = deciding ? null : current?.id ?? null;
  const pick = (id: string | null) => { previewKind(null); setDeciding(false); setOver(null); setPicked(id); };
  const decide = () => { previewKind(null); setOver(null); setDeciding(true); };
  const next = () => {
    if (!review || deciding) return;
    if (!current) return review.items.length ? pick(review.items[0]!.id) : decide();
    const group = review.groups.find(g => g.how === current.how)!.list;
    const item = group[group.indexOf(current) + 1];
    if (item) pick(item.id);
    else decide();
  };
  const previous = () => {
    if (deciding) return setDeciding(false);
    if (!current || !review) return;
    const group = review.groups.find(g => g.how === current.how)!.list;
    pick(group[group.indexOf(current) - 1]?.id ?? null);
  };
  const session: Session | null = review && {
    peek: !current && over && !deciding ? review.byId.get(over) ?? null : null,
    arrival: id => light ? Math.min(1, Math.max(0, progress * (light.depth + 1) - (light.distance.get(id) ?? 0))) : 1,
    review, preview, previewKind, current, deciding, omitted, pick, decide, next, previous,
    toggle: id => setOmitted(prev => toggle(review.impact, prev, id)),
    reset: () => setOmitted(new Set()),
  };

  useLayoutEffect(() => {
    const el = root.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [whole, picked, pin, deciding, dismissed, area, busy]);
  useEffect(() => {
    if (impact) grow(790, setProgress);
  }, [impact, grow]);

  const { top, left } = insets;
  const bottom = size.h - insets.bottom;
  const right = size.w - insets.right;
  const frame = useMemo(() => ({
    cx: (left + right) / 2, cy: (top + bottom) / 2,
    r: Math.max(50, Math.min((right - left) / 2 - (impact ? 366 : 198), (bottom - top) / 2 - (impact ? 13 : 20))),
  }), [top, left, right, bottom, impact]);
  const branch = useMemo(() => area && !review ? new Set(underOf(ring, area)) : null, [area, review, ring]);
  const fork = area && branch && !busy ? area : null;
  const spot = (id: string) => spotAt(seats.get(id)!, ring.deep, frame, eye);
  const room: Room = { ring, ...frame, left, right, top, bottom, spot };

  const fly = (to: Eye) => {
    setBusy(true);
    root.current?.focus({ preventScroll: true });
    setOver(null);
    setPin(null);
    if (to.z === 1) { setArea(null); setBookmark(null); }
    const from = eye;
    steps(420, (u) => {
      const s = eased(u);
      const mix = (a: number, b: number) => a + (b - a) * s;
      setBusy(u < 1);
      setEye(u >= 1 ? to : { x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z) });
    });
  };
  const cancel = useCallback(() => { steps(0, () => setBusy(false)); }, [steps]);
  const arrive = (id: string) => {
    const ids = underOf(ring, id);
    const target = eyeOn(ring, ids, frame, { w: (right - left) * 0.48, h: (bottom - top) * 0.66 }, ring.areas.includes(id) ? 7 : 12);
    setBookmark(null);
    setArea(id);
    fly(target.z === 1 ? { ...ALL, z: 1.04 } : target);
  };
  const manual = useCallback(() => {
    if (area && !review) setBookmark(area);
    setArea(null);
  }, [area, review]);
  useEffect(() => {
    if (whole) setBookmark(null);
  }, [whole]);
  const returnFrom = () => {
    if (bookmark) return arrive(bookmark);
    const parent = area && ring.places.get(area)?.up;
    if (parent && parent !== ring.middle && !review) arrive(parent);
    else fly(ALL);
  };
  useEffect(() => {
    const el = root.current!;
    const wheel = (e: WheelEvent) => {
      if (!(e.target instanceof Element) || e.target.closest("[data-scroll]")) return;
      e.preventDefault();
      const bounds = el.getBoundingClientRect();
      const by = Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.008 : 0.0016));
      const p = { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
      cancel(); previewKind(null); setOver(null); setPin(null); manual();
      setEye(had => nearer(had, frame, p, by));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [cancel, frame, manual]);

  const known = useMemo(() => lit.filter(l => ring.places.has(l.id)), [lit, ring]);
  const shown = !impact && dismissed !== lit ? known : [];
  const ties = useMemo(() => {
    const all = new Map<string, { rests: string[]; waits: string[] }>();
    for (const { from, to } of design.ties) {
      if (!ring.places.has(from) || !ring.places.has(to)) continue;
      for (const id of [from, to]) if (!all.has(id)) all.set(id, { rests: [], waits: [] });
      all.get(from)!.rests.push(to);
      all.get(to)!.waits.push(from);
    }
    return all;
  }, [design, ring]);
  const pointing = pin ?? (!impact && !shown.length && whole && over && ties.has(over) ? over : null);
  const links = pointing ? ties.get(pointing) : undefined;
  const shades = new Map<string, string>();
  if (colors && !impact) {
    if (pointing) {
      shades.set(pointing, ring.places.get(pointing)?.state === "open" ? colors.you : colors.ink);
      for (const id of links?.rests ?? []) shades.set(id, colors.cool);
      for (const id of links?.waits ?? []) shades.set(id, colors.hot);
    } else for (const l of shown) shades.set(l.id, colors[TONES[l.tone ?? "you"]]);
  }
  useLayoutEffect(() => {
    const el = canvas.current!;
    if (!colors || !size.w) return;
    const pen = el.getContext("2d");
    if (!pen) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const letters = parseFloat(getComputedStyle(face.current!).fontSize) || 15;
    labels.current = [];
    spots.current = paint(pen, { ring, seats, hues: design.hues, frame, eye, colors, lit: shades, at, over, size, letters, light, selected, preview, review, omitted, progress, top, bottom, busy, branch, fork, labels: labels.current, widths: widths.current });
  });

  const choose = (id: string) => {
    setOver(null);
    if (review) {
      if (review.byId.has(id)) {
        pick(id);
        if (!whole) fly(ALL);
      } else if (whole && ring.areas.includes(id)) arrive(id);
      else if (whole) blank();
      return;
    }
    if ((whole && ring.areas.includes(id)) || (area && id !== area && ring.kids.has(id))) return arrive(id);
    if (whole && pin !== id && ties.has(id)) return setPin(id);
    onGo(id);
  };
  const blank = () => {
    if (!whole) return returnFrom();
    if (deciding) setDeciding(false);
    else if (review) pick(null);
    else if (pin) setPin(null);
    else if (shown.length) setDismissed(lit);
    setOver(null);
  };
  const near = (x: number, y: number) => {
    const name = labels.current.find(b => b.x <= x && x < b.x + b.w && b.y <= y && y < b.y + b.h);
    if (name) return name.id;
    let found: string | null = null;
    let best = 15;
    for (const [id, p] of spots.current) {
      const dist = Math.hypot(p.x - x, p.y - y);
      const item = review?.byId.get(id);
      if (whole && review && !item && !ring.areas.includes(id)) continue;
      const far = dist + (item || shades.has(id) ? -5 : 0) - (item?.how === "clash" && dist <= 8 ? 4 : 0);
      if (far < best) { found = id; best = far; }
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
    cancel();
    e.currentTarget.setPointerCapture(e.pointerId);
    root.current?.focus({ preventScroll: true });
    drag.current = { ...inside(e), eye, moved: false };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const p = inside(e);
    const d = drag.current;
    if (!d) {
      if (busy) return;
      const id = near(p.x, p.y);
      return setOver(id && whole && review && !review.byId.has(id) ? null : id);
    }
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) < 5) return;
    d.moved = true;
    setOver(null);
    manual();
    setEye(held({ ...d.eye, x: d.eye.x + p.x - d.x, y: d.eye.y + p.y - d.y }, frame));
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const p = inside(e);
    const id = near(p.x, p.y);
    if (id) choose(id);
    else blank();
  };
  const key = (e: KeyboardEvent) => {
    const handle = (action: () => void) => { e.preventDefault(); e.stopPropagation(); action(); };
    if (e.key === "Escape" && (!whole || review || pointing || shown.length || over)) return handle(blank);
    if (e.key === "0") return handle(() => fly(ALL));
    if (review && whole) {
      if (e.key === "ArrowRight") return handle(next);
      if (e.key === "ArrowLeft") return handle(previous);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const { groups } = review;
        const i = groups.findIndex(g => g.how === current?.how);
        const dir = e.key === "ArrowDown" ? 1 : -1;
        const group = groups[((i < 0 && dir < 0 ? 0 : i) + dir + groups.length) % groups.length];
        if (group) return handle(() => pick(group.list[0]!.id));
      }
      if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) return handle(next);
    }
    if (e.target !== e.currentTarget) return;
    const from = over ?? area ?? (ring.places.has(at) ? at : ring.middle);
    const parent = ring.places.get(from)?.up;
    const row = parent ? ring.kids.get(parent)! : [from];
    const to: Record<string, () => string | undefined> = {
      ArrowRight: () => row[(row.indexOf(from) + 1) % row.length],
      ArrowLeft: () => row[(row.indexOf(from) - 1 + row.length) % row.length],
      ArrowDown: () => ring.kids.get(from)?.[0],
      ArrowUp: () => parent ?? undefined,
    };
    const step = to[e.key];
    if (step) return handle(() => {
      const id = step() ?? from;
      setOver(id);
      const p = spot(id);
      if (!whole && (p.x < left + 18 || p.x > right - 18 || p.y < top + 18 || p.y > bottom - 18)) {
        setEye(held({ ...eye, x: eye.x + frame.cx - p.x, y: eye.y + frame.cy - p.y }, frame));
      }
    });
    if (e.key === "Enter") return handle(() => choose(from));
    if (["+", "=", "-"].includes(e.key)) return handle(() => {
      manual();
      fly(nearer(eye, frame, spot(selected ?? from), e.key === "-" ? 1 / 1.6 : 1.6));
    });
  };

  return <div ref={root} className="lm-above-ring" role="application" aria-label={w.ring(ring.places.get(ring.middle)!.name, ring.places.size)} tabIndex={0} onKeyDown={key}>
    <i ref={face} className="lm-above-letters" aria-hidden="true" />
    <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)}
      onPointerLeave={() => !drag.current && setOver(null)} data-over={over ? "" : undefined} />
    {size.w > 0 && whole && (session
      ? <Proposal room={room} session={session} actions={props} />
      : <Guide room={room} actions={props} lit={shown} id={pointing} links={links} pinned={!!pin} choose={choose} close={blank} />)}
    {fork && <Branch room={room} id={fork} choose={choose} hue={design.hues[ring.areaOf.get(fork) ?? ""] ?? 200} />}
    {!whole && <div className="return" style={{ left: left + 20, top: top + 10 }}>
      <button type="button" onClick={() => fly(ALL)}>← {review ? w.reviewAgain : w.all}</button>
      {bookmark && <button type="button" onClick={returnFrom}>← {ring.places.get(bookmark)?.name}</button>}
      {area && !review && !ring.areas.includes(area) && <button type="button" onClick={returnFrom}>{w.back}</button>}
      {area && !review && <button type="button" onClick={() => onGo(area)}>{ring.places.get(area)?.name} ↗</button>}
    </div>}
    {!busy && !(whole && review) && over && ring.places.has(over) && !pointing && over !== selected &&
      <Tip room={room} id={over} item={review?.byId.get(over)} />}
  </div>;
}
