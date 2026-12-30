// From above, on the round tree: when something new comes in, light runs from where it grows along the branches to all it
// touches, and the tree says the rest. One goes through what matters one place at a time: the tree comes nearer, the place
// stands beside free room and its reason is read there. Taking it, taking it without some, or leaving it stays at the corner.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { useColors } from "./colors";
import { withAdded, type AboveDesign, type AboveProps, type Lane } from "./design";
import { fullName } from "./Ring";
import { ALL, ringOf, underOf, type Eye } from "./round";
import { headOf, LANES, laneOf, lightOf, stepFrom } from "./light";
import { paint, type Box, type Glow, type Tied } from "./paint";
import { NOTE, Ring, type Lead, type RingHands, type RingView, type Told } from "./Ring";
import { namesOf } from "../words";

const NONE: ReadonlySet<string> = new Set();
const TONE: Record<Lane, Told["tone"]> = { clash: "bad", again: "you", changes: "cool", helps: "cool", new: "new" };
/** Px between a place and what is said of it, and the small ring's size. */
const MINI = 128;
const NO_BOXES: readonly Box[] = [];
/** Px of height under which the kinds stand side by side: one under the other they would not all be in the window. */
const LOW = 520;

export function Above({ design, at, impact, lit, insets, onGo, onAbout, onAnswer, onTake, onLeave, hands: asked, onHand, children }: AboveProps) {
  const shown = useMemo(() => (impact ? withAdded(design, impact.added) : design), [design, impact]);
  const ring = useMemo(() => ringOf(shown), [shown]);
  const hands = useRef<RingHands>(null);
  const [without, setWithout] = useState(NONE);
  /** The touched place that is being read. */
  const [on, setOn] = useState<string | null>(null);
  const thing = impact?.id ?? null;
  const [had, setHad] = useState(thing);
  // looked away from it and back, it stands as one left it
  if (thing && had !== thing) {
    setHad(thing);
    setWithout(NONE);
    setOn(null);
  }
  // a new thing is first seen on all of the tree, wherever one was
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) hands.current?.look([]);
    first.current = false;
  }, [thing]);

  const light = useMemo(() => (impact ? lightOf(ring, impact, without) : null), [ring, impact, without]);
  const glow = useMemo<Omit<Glow, "came"> | null>(() => (light ? { origin: light.origin, beams: light.beams, marks: light.marks, far: light.far, focus: on } : null), [light, on]);
  // by name at first sight: what cannot stay, or where there is none what waits for a look, and the new thing itself
  const leads = useMemo<readonly Lead[] | undefined>(() => {
    if (!light) return undefined;
    const hurt = (light.lanes.clash.length ? light.lanes.clash : light.lanes.again).map((id): Lead => ({ id, tone: light.marks.get(id) === "out" ? "soft" : light.lanes.clash.length ? "bad" : "you" }));
    return [...hurt.slice(0, 6), ...(light.origin && light.fresh.has(light.origin) ? [{ id: light.origin, tone: "new" } satisfies Lead] : [])];
  }, [light]);
  const told = useCallback((id: string): Told | null => {
    const lane = light ? laneOf(light, id) : null;
    if (!light || !lane) return null;
    return { tone: TONE[lane], kind: without.has(id) ? t("lab.above.left") : t(`lab.above.kind.${lane}`), why: light.hits.get(id)?.why ?? ring.places.get(id)!.text };
  }, [light, without, ring]);

  // ---------- what rests on what ----------
  const book = useMemo(() => {
    const [on, under] = [new Map<string, string[]>(), new Map<string, string[]>()];
    for (const tie of design.ties) {
      on.set(tie.from, [...(on.get(tie.from) ?? []), tie.to]);
      under.set(tie.to, [...(under.get(tie.to) ?? []), tie.from]);
    }
    return { on, under };
  }, [design.ties]);
  const tied = useCallback((id: string): readonly Tied[] => [...(book.on.get(id) ?? []).map((x): Tied => ({ id: x, on: true })), ...(book.under.get(id) ?? []).map((x): Tied => ({ id: x, on: false }))].filter((x) => ring.seats.has(x.id)), [book, ring]);
  const tiedLine = useCallback((id: string) => {
    const on = (book.on.get(id) ?? []).filter((x) => ring.seats.has(x)).map((x) => fullName(ring, x));
    const under = (book.under.get(id) ?? []).length;
    return [on.length ? t("lab.above.rests", { names: namesOf(on) }) : "", under ? t("lab.above.under", { n: under }) : ""].filter(Boolean).join(" ") || null;
  }, [book, ring]);

  // ---------- the hand ----------
  const root = useRef<HTMLDivElement>(null);
  const go = (id: string | null) => {
    setOn(id);
    if (id) hands.current?.near(id);
    else hands.current?.look([]);
    // the tree has the keys from here: Space goes on to the next, Escape comes back
    if (id) root.current?.querySelector<HTMLElement>(".lm-above-ring")?.focus({ preventScroll: true });
  };
  const press = (id: string) => (light && laneOf(light, id) ? go(id) : onGo(id));
  const next = (by: 1 | -1): string | null => {
    const to = light && stepFrom(light, on, by);
    if (light) go(to);
    return to;
  };
  const leaveOut = (id: string) =>
    setWithout((had) => {
      const now = new Set(had);
      if (!now.delete(id)) now.add(id);
      return now;
    });
  // ---------- without a hand ----------
  const was = useRef<{ eye: Eye; on: string | null }[]>([]);
  const steps = () => void was.current.push({ eye: hands.current?.eye() ?? ALL, on });
  useImperativeHandle(asked, () => ({
    show: (ids, near) => {
      steps();
      const here = ids.filter((id) => ring.seats.has(id));
      const [one] = here;
      if (one && here.length === 1 && near) {
        if (light && laneOf(light, one)) return go(one);
        setOn(null);
        return hands.current?.near(one);
      }
      setOn(null);
      // an area is seen with all in it; what lies all over the tree is seen on all of it
      hands.current?.look(near ? here.flatMap((id) => underOf(ring, id)) : []);
    },
    zoom: (by) => {
      steps();
      hands.current?.zoom(by);
    },
    back: () => {
      const to = was.current.pop();
      if (!to) return false;
      setOn(to.on);
      hands.current?.goTo(to.eye);
      return true;
    },
    through: (lane) => {
      const to = light && (lane ? light.lanes[lane][0] : stepFrom(light, null, 1));
      if (!to) return null;
      steps();
      go(to);
      return to;
    },
    next: (by) => {
      steps();
      return next(by);
    },
    leaveOut: (out) => {
      if (!light || !on || !laneOf(light, on)) return null;
      if (without.has(on) !== out) leaveOut(on);
      return on;
    },
    away: () => !!on && (go(null), true),
    without: () => [...without],
  }));

  // where the words at the corners stand: the tree draws no name under them
  const [keep, setKeep] = useState(NO_BOXES);
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setHigh(el.clientHeight);
    read();
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    seen?.observe(el);
    return () => seen?.disconnect();
  }, []);
  useLayoutEffect(() => {
    const words = [...(root.current?.querySelectorAll<HTMLElement>(":scope > :is(.lm-above-said, .lm-above-key)") ?? [])].map((el): Box => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
    // and where the small ring comes up while one is near
    const wide = root.current?.clientWidth ?? 0;
    const now = [...words, { x: miniSide() === "left" ? insets.left + 22 : wide - insets.right - 22 - MINI, y: high - insets.bottom - 14 - MINI, w: MINI, h: MINI, own: true }];
    setKeep((had) => (had.length === now.length && had.every((b, i) => b.x === now[i]!.x && b.y === now[i]!.y && b.w === now[i]!.w && b.h === now[i]!.h) ? had : now));
  }, [impact, lit, on, without, high, insets, children]);
  const lane = light && on ? laneOf(light, on) : null;
  const row = light && lane ? light.lanes[lane] : [];
  const start = light ? LANES.find((l) => light.lanes[l].length) : undefined;

  return (
    <div ref={root} className="lm-above" data-new={impact ? "" : undefined}>
      <Ring design={shown} at={at} lit={lit} glow={glow} arrive={thing} reach={light?.reach ?? 0} leads={leads} told={told} tied={tied} tiedLine={tiedLine} keep={keep} onPress={press} onBeside={() => on && go(null)} onNext={light ? next : undefined} onEscape={() => !!on && (go(null), true)} insets={insets} hands={hands} onHand={onHand}>
        {(view) => (
          <>
            {light && on && lane ? (
              <Note view={view} id={on} tone={TONE[lane]} kind={without.has(on) ? t("lab.above.left") : t(`lab.above.kind.${lane}`)} why={told(on)?.why ?? ""} nth={row.indexOf(on)} n={row.length} out={without.has(on)} insets={insets} onNext={() => next(1)} onOut={() => leaveOut(on)} onAbout={() => onAbout([on])} />
            ) : null}
            {view.eye.z > 1.2 ? <Mini view={view} design={shown} glow={glow} insets={insets} onAll={() => go(null)} /> : null}
          </>
        )}
      </Ring>
      {impact && light ? (
        <section className="lm-above-said" style={{ insetBlockStart: insets.top + 14 }} aria-live="polite">
          <h2 dir="auto">{headOf(impact)}</h2>
          <p dir="auto">{impact.says}</p>
          {impact.ask ? (
            <button type="button" className="lm-above-ask" onClick={onAnswer}>
              <i />
              <span dir="auto">{impact.ask}</span>
            </button>
          ) : null}
          <div>
            {on ? (
              <button type="button" onClick={() => go(null)}>
                {t("lab.above.whole")}
              </button>
            ) : start ? (
              <button type="button" onClick={() => next(1)}>
                {start === "clash" ? t("lab.above.see", { n: light.lanes.clash.length }) : t("lab.above.through")}
              </button>
            ) : null}
            <button type="button" onClick={() => onTake([...without])}>
              {without.size ? t("lab.above.takeWithout", { n: without.size }) : t("lab.above.take")}
            </button>
            <button type="button" onClick={onLeave}>
              {t("lab.offer.leave")}
            </button>
          </div>
          <div className="lm-above-kinds" role="group" aria-label={t("lab.above.what")} data-low={high && high - insets.top - insets.bottom < LOW ? "" : undefined}>
            {LANES.filter((l) => light.lanes[l].length).map((l) => (
              <button key={l} type="button" data-kind={l} data-on={lane === l ? "" : undefined} onClick={() => go(light.lanes[l][0]!)}>
                <i />
                <span dir="auto">{t(`lab.above.count.${l}`, { n: light.lanes[l].length })}</span>
              </button>
            ))}
          </div>
        </section>
      ) : children}
      {light ? null : <Key design={design} insets={insets} />}
    </div>
  );
}

/** The small ring stands at the end of the window's line, away from her words. */
const miniSide = (): "left" | "right" => (document.documentElement.dir === "rtl" ? "left" : "right");

/** What is one thing and what another, as the lab says it. */
function Key({ design, insets }: { design: AboveDesign; insets: Insets }) {
  const states = (["kept", "draft", "open", "empty"] as const).filter((s) => s !== "empty" || design.places.some((p) => p.state === "empty"));
  return (
    <p className="lm-above-key" style={{ insetBlockEnd: insets.bottom + 12 }} aria-hidden="true">
      {states.map((s) => (
        <span key={s}>
          <i data-state={s} />
          {t(`lab.above.${s}`)}
        </span>
      ))}
    </p>
  );
}

interface NoteProps {
  view: RingView;
  id: string;
  tone: Told["tone"];
  kind: string;
  why: string;
  /** Which of its kind it is, from 0, and how many there are. */
  nth: number;
  n: number;
  out: boolean;
  insets: Insets;
  onNext: () => void;
  onOut: () => void;
  onAbout: () => void;
}
/** What is said of the place one reads, right beside it, on the side away from the middle; it goes with the place. */
function Note({ view, id, tone, kind, why, nth, n, out, insets, onNext, onOut, onAbout }: NoteProps) {
  const box = useRef<HTMLElement>(null);
  const [own, setOwn] = useState({ w: NOTE.w - 10, h: 190 });
  useLayoutEffect(() => {
    const el = box.current;
    if (el) setOwn((had) => (had.w === el.offsetWidth && had.h === el.offsetHeight ? had : { w: el.offsetWidth, h: el.offsetHeight }));
  }, [id, out, why, view.size]);
  const [p, seat] = [view.spot(id), view.seats.get(id)];
  if (!p || !seat) return null;
  const within = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
  const left = Math.cos(seat.a) < 0;
  const x = within(left ? p.x - NOTE.gap - own.w : p.x + NOTE.gap, insets.left + 10, view.size.w - insets.right - own.w - 10);
  const y = within(p.y - own.h / 2, insets.top + 10, view.size.h - insets.bottom - own.h - 10);
  return (
    <section ref={box} className="lm-above-note" data-kind={tone} data-out={out ? "" : undefined} style={{ left: x, top: y }} aria-live="polite">
      <em>
        {kind}
        {n > 1 ? <span dir="auto">{t("lab.above.nth", { nth: nth + 1, n })}</span> : null}
      </em>
      <h3 dir="auto">{fullName(view.ring, id)}</h3>
      {why ? <p dir="auto">{why}</p> : null}
      <div>
        <button type="button" onClick={onNext}>
          {nth + 1 < n ? t("lab.above.on") : t("lab.above.whole")}
        </button>
        <button type="button" onClick={onOut}>
          {out ? t("lab.above.putBack") : t("lab.above.out")}
        </button>
        <button type="button" onClick={onAbout}>
          {t("lab.above.about")}
        </button>
      </div>
    </section>
  );
}

/** While one is near: all of the tree, small, with the part of it that is in the window. A press comes back to all of it. */
function Mini({ view, design, glow, insets, onAll }: { view: RingView; design: AboveDesign; glow: Omit<Glow, "came"> | null; insets: Insets; onAll: () => void }) {
  const root = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useColors(root);
  const { ring, seats, frame, eye, size } = view;
  const r = MINI / 2 - 7;
  useLayoutEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !colors) return;
    const ratio = window.devicePixelRatio || 1;
    if (el.width !== Math.round(MINI * ratio)) el.width = el.height = Math.round(MINI * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    paint(pen, { ring, seats, hues: design.hues, frame: { cx: MINI / 2, cy: MINI / 2, r }, eye: ALL, colors, lit: new Map(), glow: glow ? { ...glow, came: Infinity } : null, at: null, over: null, size: { w: MINI, h: MINI }, letters: 12, small: true });
  }, [ring, seats, design.hues, colors, glow, r]);
  // the window, in the small ring's own px
  const k = r / frame.r / eye.z;
  const edge = (n: number) => Math.max(0, Math.min(MINI, MINI / 2 + n * k));
  const [l, t0, rt, b] = [edge(-frame.cx - eye.x), edge(-frame.cy - eye.y), edge(size.w - frame.cx - eye.x), edge(size.h - frame.cy - eye.y)];
  const side = miniSide();
  return (
    <button ref={root} type="button" className="lm-above-mini lm-above-here" style={{ [side]: insets[side] + 22, bottom: insets.bottom + 14, inlineSize: MINI, blockSize: MINI }} aria-label={t("lab.above.here")} title={t("lab.above.here")} onClick={onAll}>
      <canvas ref={canvas} />
      <i style={{ left: l, top: t0, width: rt - l, height: b - t0 }} />
    </button>
  );
}
