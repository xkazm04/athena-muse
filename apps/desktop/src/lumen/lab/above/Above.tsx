// From above, on the round tree: when something new comes in, light runs from where it grows along the branches to all it
// touches, and the tree says the rest. One goes through what matters one place at a time: the tree comes nearer, the place
// stands beside free room and its reason is read there, while the words at the corner step back. Taking it, taking it without
// some, or leaving it stays at the corner.

import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motionStilled } from "../../../ui/look";
import type { Insets } from "../../canvas/types";
import { t } from "../../locale/t";
import { useColors } from "./colors";
import { withAdded, type AboveDesign, type AboveProps, type Lane } from "./design";
import { ALL, held, ringOf, underOf, type Eye, type Ring as Laid } from "./round";
import { headOf, LANES, laneOf, lightOf, NOTE, stepFrom, type Light } from "./light";
import { beamsOf, heldBy, paintLight, paintMarks, paintTree, type Box, type Tied } from "./paint";
import { branchesOf } from "./plan";
import { fullName, MOVED, Ring, type Lead, type Told } from "./Ring";
import { useSame } from "./same";
import { Stage } from "./stage";
import { namesOf } from "../words";

const NONE: ReadonlySet<string> = new Set();
const TONE: Record<Lane, Told["tone"]> = { clash: "bad", again: "you", changes: "cool", helps: "cool", new: "new" };
/** Part of the window one step to a side takes. */
const MOVES = 0.3;
/** Px of the small ring. */
const MINI = 132;
const NO_BOXES: readonly Box[] = [];
const NO_SIDE = { left: 0, right: 0 };
/** Px of height under which the kinds stand side by side: one under the other they would not all be in the window. */
const LOW = 520;

export function Above(given: AboveProps) {
  const { onGo, onAbout, onAnswer, onTake, onLeave, hands: asked, onHand, children } = given;
  // the lab is read anew all the time: what says the same is the same
  const [design, impact, lit, insets, at] = [useSame(given.design), useSame(given.impact), useSame(given.lit), useSame(given.insets), given.at];
  const shown = useMemo(() => (impact ? withAdded(design, impact.added) : design), [design, impact]);
  // what is new gets room of its own at the rim: its marks stand apart
  const ring = useMemo(() => ringOf(shown, impact ? new Set(impact.added.map((p) => p.id)) : undefined), [shown, impact]);
  const [stage] = useState(() => new Stage());
  const [without, setWithout] = useState(NONE);
  /** The touched place that is being read, and those that were. */
  const [on, setOn] = useState<string | null>(null);
  const [seen, setSeen] = useState(NONE);
  const [near, setNear] = useState(false);
  const thing = impact?.id ?? null;
  const [had, setHad] = useState(thing);
  // looked away from it and back, it stands as one left it
  if (thing && had !== thing) {
    setHad(thing);
    setWithout(NONE);
    setSeen(NONE);
    setOn(null);
  }
  // a new thing is first seen on all of the tree, wherever one was
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) stage.go(ALL);
    first.current = false;
  }, [stage, thing]);
  useEffect(() => {
    stage.onNear = setNear;
    return () => void (stage.onNear = () => undefined);
  }, [stage]);

  const light = useMemo(() => (impact ? lightOf(ring, impact, without) : null), [ring, impact, without]);
  const lane = light && on ? laneOf(light, on) : null;
  const focus = lane ? on : null;
  const next = useMemo(() => (light && focus ? stepFrom(light, focus, 1) : null), [light, focus]);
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
    const put = (to: Map<string, string[]>, id: string, other: string) => void (to.get(id)?.push(other) ?? to.set(id, [other]));
    for (const tie of design.ties) {
      put(on, tie.from, tie.to);
      put(under, tie.to, tie.from);
    }
    return { on, under };
  }, [design.ties]);
  const tied = useCallback((id: string): readonly Tied[] => [...(book.on.get(id) ?? []).map((x): Tied => ({ id: x, on: true })), ...(book.under.get(id) ?? []).map((x): Tied => ({ id: x, on: false }))].filter((x) => ring.seats.has(x.id)), [book, ring]);
  const tiedLine = useCallback((id: string) => {
    const on = (book.on.get(id) ?? []).filter((x) => ring.seats.has(x)).map((x) => fullName(ring, x));
    const under = (book.under.get(id) ?? []).length;
    return [on.length ? t("lab.above.rests", { names: namesOf(on) }) : "", under ? t("lab.above.under", { n: under }) : ""].filter(Boolean).join(" ") || null;
  }, [book, ring]);
  /** How many places wait for the person, by area. */
  const waits = useMemo(() => {
    const out = new Map<string, number>();
    for (const p of design.places) if (p.state === "open") out.set(ring.areaOf.get(p.id) ?? "", (out.get(ring.areaOf.get(p.id) ?? "") ?? 0) + 1);
    return out;
  }, [design, ring]);

  // ---------- the hand ----------
  const root = useRef<HTMLDivElement>(null);
  /** The tree has the keys from here: Space goes on to the next, Escape comes back. Who writes somewhere else keeps them. */
  const keys = () => {
    const [el, had] = [root.current, document.activeElement];
    if (el && (!had || had === document.body || el.contains(had))) el.querySelector<HTMLElement>(".lm-above-ring")?.focus({ preventScroll: true });
  };
  const go = (id: string | null) => {
    setOn(id);
    keys();
    if (id) {
      setSeen((had) => (had.has(id) ? had : new Set(had).add(id)));
      stage.to(id);
    } else stage.go(ALL);
  };
  const press = (id: string) => (light && laneOf(light, id) ? go(id) : onGo(id));
  const step = (by: 1 | -1): string | null => {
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
  const steps = () => void was.current.push({ eye: stage.aim(), on });
  useImperativeHandle(asked, () => ({
    show: (ids, near) => {
      steps();
      const here = ids.filter((id) => ring.seats.has(id));
      const [one] = here;
      if (one && here.length === 1 && near) {
        if (light && laneOf(light, one)) return go(one);
        setOn(null);
        return stage.to(one);
      }
      setOn(null);
      // an area is seen with all in it; what lies all over the tree is seen on all of it
      stage.look(near ? here.flatMap((id) => underOf(ring, id)) : []);
    },
    zoom: (by) => {
      steps();
      stage.zoom(by);
    },
    move: (x, y) => {
      const eye = stage.aim();
      const el = root.current;
      if (eye.z === 1 || !el) return false;
      steps();
      stage.go(held({ ...eye, x: eye.x - x * el.clientWidth * MOVES, y: eye.y - y * el.clientHeight * MOVES }, stage.window().frame), true);
      return true;
    },
    back: () => {
      const to = was.current.pop();
      if (!to) return false;
      setOn(to.on);
      stage.go(to.eye, true);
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
      return step(by);
    },
    leaveOut: (out) => {
      if (!light || !on || !laneOf(light, on)) return null;
      if (without.has(on) !== out) leaveOut(on);
      return on;
    },
    away: () => !!on && (go(null), true),
    without: () => [...without],
  }));

  // where the words at the corners stand: the tree goes aside for them, and draws no name under them
  const [keep, setKeep] = useState(NO_BOXES);
  const [beside, setBeside] = useState(NO_SIDE);
  const [high, setHigh] = useState(0);
  const [note, setNote] = useState({ w: NOTE.w, h: NOTE.h });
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
    const el = root.current;
    if (!el) return;
    const words = [...el.querySelectorAll<HTMLElement>(":scope > .lm-above-said, :scope > .lm-above-key")].filter((x) => !near || x.matches(".lm-above-said")).map((x): Box => ({ x: x.offsetLeft, y: x.offsetTop, w: x.offsetWidth, h: x.offsetHeight }));
    // and where the small ring comes up while one is near
    const wide = el.clientWidth;
    const now = [...words, ...(near ? [{ x: miniSide() === "left" ? insets.left + 22 : wide - insets.right - 22 - MINI, y: high - insets.bottom - 14 - MINI, w: MINI, h: MINI }] : [])];
    setKeep((had) => (had.length === now.length && had.every((b, i) => b.x === now[i]!.x && b.y === now[i]!.y && b.w === now[i]!.w && b.h === now[i]!.h) ? had : now));
    const [said] = impact ? words : [];
    const left = said ? said.x + said.w / 2 < wide / 2 : false;
    const side = !said ? NO_SIDE : left ? { left: said.x + said.w - insets.left, right: 0 } : { left: 0, right: wide - said.x - insets.right };
    setBeside((had) => (had.left === side.left && had.right === side.right ? had : side));
  }, [impact, lit, focus, without, high, insets, near, children]);

  const row = light && lane ? light.lanes[lane] : [];
  const nth = focus ? row.indexOf(focus) : 0;
  const start = light ? LANES.find((l) => light.lanes[l].length) : undefined;
  // the kinds go up to where her words were, and down again
  const kinds = useRef<HTMLDivElement>(null);
  const stood = useRef<{ thing: string | null; top: number }>({ thing: null, top: 0 });
  const reading = !!focus;
  useLayoutEffect(() => {
    const el = kinds.current;
    if (!el) return;
    const [had, top] = [stood.current, el.offsetTop];
    stood.current = { thing, top };
    if (had.thing === thing && had.top !== top && !motionStilled()) el.animate?.([{ transform: `translateY(${had.top - top}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
  }, [thing, reading]);

  return (
    <div ref={root} className="lm-above" data-new={impact ? "" : undefined} data-near={near ? "" : undefined} data-reading={reading ? "" : undefined}>
      <Ring stage={stage} ring={ring} hues={shown.hues} at={at} lit={lit} light={light} arrive={thing} focus={focus} next={next} seen={seen} leads={leads} told={told} tied={tied} tiedLine={tiedLine} keep={keep} beside={beside} words={beside} note={note} waits={waits} insets={insets} onPress={press} onBeside={() => on && go(null)} onNext={light ? step : undefined} onEscape={() => !!on && (go(null), true)} onHand={() => onHand?.()}>
        {light && focus && lane ? (
          <Note key={focus} stage={stage} ring={ring} id={focus} tone={TONE[lane]} kind={without.has(focus) ? t("lab.above.left") : t(`lab.above.kind.${lane}`)} why={told(focus)?.why ?? ""} nth={nth} n={row.length} next={next} out={without.has(focus)} onSize={setNote} onNext={() => step(1)} onOut={() => (leaveOut(focus), keys())} onAbout={() => onAbout([focus])} />
        ) : null}
        {near ? <Mini stage={stage} ring={ring} hues={shown.hues} light={light} focus={focus} next={next} seen={seen} insets={insets} onAll={() => go(null)} /> : null}
      </Ring>
      {impact && light ? (
        <section className="lm-above-said" data-low={high && high - insets.top - insets.bottom < LOW ? "" : undefined} style={{ insetBlockStart: insets.top + 14 }} aria-live="polite">
          <h2 dir="auto">{headOf(impact)}</h2>
          {reading ? null : (
            <p dir="auto" className="lm-above-says">
              {impact.says}
            </p>
          )}
          {impact.ask && !reading ? (
            <button type="button" className="lm-above-ask" onClick={onAnswer}>
              <i />
              <span dir="auto">{impact.ask}</span>
            </button>
          ) : null}
          <div key={reading ? "read" : "all"} className="lm-above-do">
            {reading ? (
              <button type="button" onClick={() => go(null)}>
                {t("lab.above.whole")}
              </button>
            ) : (
              <>
                {start ? (
                  <button type="button" onClick={() => step(1)}>
                    {start === "clash" ? t("lab.above.see", { n: light.lanes.clash.length }) : t("lab.above.through")}
                  </button>
                ) : null}
                <button type="button" onClick={() => onTake([...without])}>
                  {without.size ? t("lab.above.takeWithout", { n: without.size }) : t("lab.above.take")}
                </button>
                <button type="button" onClick={onLeave}>
                  {t("lab.offer.leave")}
                </button>
              </>
            )}
          </div>
          <div ref={kinds} className="lm-above-kinds" role="group" aria-label={t("lab.above.what")}>
            {LANES.filter((l) => light.lanes[l].length).map((l) => {
              const [n, read] = [light.lanes[l].length, light.lanes[l].filter((id) => seen.has(id)).length];
              return (
                <button key={l} type="button" data-kind={l} data-on={lane === l ? "" : undefined} data-read={read ? "" : undefined} title={read ? t("lab.above.seen", { n: read, all: n }) : undefined} style={{ "--lm-above-read": read / n } as CSSProperties} onClick={() => go(light.lanes[l][0]!)}>
                  <i />
                  <span dir="auto">{t(`lab.above.count.${l}`, { n })}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : children}
      {light ? null : <Key design={design} insets={insets} />}
    </div>
  );
}

/** The small ring stands at the end of the window's line, away from her words. */
const miniSide = (): "left" | "right" => (document.documentElement.dir === "rtl" ? "left" : "right");

/** What is one thing and what another, as the lab says it, and how many wait for the person. */
const Key = memo(function Key({ design, insets }: { design: AboveDesign; insets: Insets }) {
  const n = (state: string) => design.places.reduce((sum, p) => sum + (p.state === state ? 1 : 0), 0);
  const states = (["open", "kept", "draft", "empty"] as const).filter((s) => (s !== "empty" && s !== "open") || n(s));
  return (
    <p className="lm-above-key" style={{ insetBlockEnd: insets.bottom + 12 }} aria-hidden="true">
      {states.map((s) => (
        <span key={s} data-state={s}>
          <i data-state={s} />
          {s === "open" ? t("lab.above.waits", { n: n(s) }) : t(`lab.above.${s}`)}
        </span>
      ))}
    </p>
  );
});

interface NoteProps {
  stage: Stage;
  ring: Laid;
  id: string;
  tone: Told["tone"];
  kind: string;
  why: string;
  /** Which of its kind it is, from 0, how many there are, and which comes after it. */
  nth: number;
  n: number;
  next: string | null;
  out: boolean;
  onSize: (size: { w: number; h: number }) => void;
  onNext: () => void;
  onOut: () => void;
  onAbout: () => void;
}
/** What is said of the place one reads, right beside it, on the side away from the middle; it goes with the place. */
function Note({ stage, ring, id, tone, kind, why, nth, n, next, out, onSize, onNext, onOut, onAbout }: NoteProps) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el) onSize({ w: el.offsetWidth, h: el.offsetHeight });
  }, [id, out, why, next, onSize]);
  useLayoutEffect(
    () =>
      stage.watch(() => {
        const [el, at] = [box.current, stage.noteBox()];
        if (el && at) el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
      }),
    [stage],
  );
  return (
    <section ref={box} className="lm-above-note" style={MOVED} data-kind={tone} data-out={out ? "" : undefined} aria-live="polite">
      <em>
        {kind}
        {n > 1 ? <span dir="auto">{t("lab.above.nth", { nth: nth + 1, n })}</span> : null}
      </em>
      <h3 dir="auto">{fullName(ring, id)}</h3>
      {why ? <p dir="auto">{why}</p> : null}
      <div>
        <button type="button" onClick={onNext}>
          {next ? t("lab.above.onTo", { name: fullName(ring, next) }) : t("lab.above.whole")}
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

interface MiniProps {
  stage: Stage;
  ring: Laid;
  hues: Readonly<Record<string, number>>;
  light: Light | null;
  focus: string | null;
  next: string | null;
  seen: ReadonlySet<string>;
  insets: Insets;
  onAll: () => void;
}
/** While one is near: all of the tree, small, with the part of it that is in the window. A press comes back to all of it. */
function Mini({ stage, ring, hues, light, focus, next, seen, insets, onAll }: MiniProps) {
  const root = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<HTMLElement>(null);
  const colors = useColors(root);
  const r = MINI / 2 - 7;
  useLayoutEffect(() => {
    const [el, plan] = [canvas.current, stage.laidOut()];
    const pen = el?.getContext?.("2d");
    if (!el || !pen || !plan || !colors) return;
    const ratio = window.devicePixelRatio || 1;
    if (el.width !== Math.round(MINI * ratio)) el.width = el.height = Math.round(MINI * ratio);
    const v = heldBy({ cx: MINI / 2, cy: MINI / 2, r }, ALL, { w: MINI, h: MINI }, ratio, true);
    paintTree(pen, v, branchesOf(plan, { colors, hues, lit: new Map(), marks: light?.marks ?? null, small: true }));
    if (!light) return;
    const beams = beamsOf(plan, light, colors, null);
    paintLight(pen, v, plan, beams, colors, Infinity, false);
    paintMarks(pen, v, plan, beams, colors, Infinity, { focus, next, seen });
  }, [stage, ring, hues, colors, light, focus, next, seen, r]);
  // the window, in the small ring's own px
  useLayoutEffect(
    () =>
      stage.watch(() => {
        const [el, size] = [view.current, stage.model?.size];
        if (!el || !size) return;
        const { frame, eye } = stage.window();
        const k = r / frame.r / eye.z;
        const edge = (n: number) => Math.max(0, Math.min(MINI, MINI / 2 + n * k));
        const [l, t0] = [edge(-frame.cx - eye.x), edge(-frame.cy - eye.y)];
        Object.assign(el.style, { transform: `translate(${l}px, ${t0}px)`, width: `${edge(size.w - frame.cx - eye.x) - l}px`, height: `${edge(size.h - frame.cy - eye.y) - t0}px` });
      }),
    [stage, r],
  );
  const side = miniSide();
  return (
    <button ref={root} type="button" className="lm-above-mini lm-above-here" style={{ [side]: insets[side] + 22, bottom: insets.bottom + 14, inlineSize: MINI, blockSize: MINI }} aria-label={t("lab.above.here")} title={t("lab.above.here")} onClick={onAll}>
      <canvas ref={canvas} />
      <i ref={view} style={MOVED} />
    </button>
  );
}
