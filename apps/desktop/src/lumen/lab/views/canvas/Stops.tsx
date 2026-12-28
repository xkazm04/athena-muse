// Going through what waits, on the ground: at each stop stand the reason with the old and the new words and what can be
// done, beside what it is about. How the stops follow is walk.ts; here is what a stop looks like and what a press does.

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import type { Lab, LabPoint } from "../../../../lib/contract";
import { andList } from "../../../locale/format";
import { isolated, t, type MessageKey } from "../../../locale/t";
import { boxToScreen, mid } from "../../../canvas/camera";
import { Pinned, standsAt, type Seen } from "../../../canvas/Canvas";
import type { Box, Camera, Size, Spot } from "../../../canvas/types";
import type { MapApi } from "../../map/LabMap";
import type { Arrangement, Look } from "../../map/look";
import { sceneOf, type Scene } from "../../map/scene";
import { nameOf, pointOf } from "../../model";
import { besides, type Side } from "../before";
import { reword, saysMore } from "../hand";
import { Reword } from "../Reword";
import type { ViewProps } from "../types";
import { ZERO } from "./Ghostly";
import { READABLE } from "../../map/measure";
import { inView, namesOn, pathOf, wayTo } from "./lines";
import { useSettled } from "./settled";
import { endWalk, nextOf, standAt, stopsOf, useWalking, type Stop, type WalkOf } from "./walk";
import "./walk.css";

/** Px of a stop's card, and ms the last sentence stays. */
const WIDE = 344;
const SAYS = 7000;
const HEAD: Record<WalkOf, MessageKey> = { again: "lab.says.walk.again", clash: "lab.says.walk.clash", drafts: "lab.says.walk.draft" };
const DONE: Record<WalkOf, MessageKey> = { again: "lab.says.walk.done.again", clash: "lab.says.walk.done.clash", drafts: "lab.says.walk.done.drafts" };
const SIDE: Record<Side["is"], MessageKey> = { before: "lab.says.walk.before", now: "lab.says.walk.now", said: "lab.says.walk.said", fresh: "lab.says.walk.fresh" };

export interface Walked {
  /** What it goes through now; null: nobody walks. */
  which: WalkOf | null;
  /** Said once at the end. */
  said: string;
  over: (at: Arrangement, scene: Scene, z: number) => ReactNode;
  pins: (see: Seen, at: Arrangement) => ReactNode;
  /** What stands at the bottom of the ground while one walks. */
  bar: (see: Seen, at: Arrangement) => ReactNode;
}

interface Goes {
  passed: ReadonlySet<string>;
  now: Stop | null;
  /** Where one was before it began, and the person's newest round then: what came later they caused on the way. */
  home: Camera | null;
  since: number;
}
const RESTS: Goes = { passed: new Set(), now: null, home: null, since: 0 };

/** `beside`: what else stands on the ground, as her question. */
export function useWalk(props: ViewProps, map: RefObject<MapApi | null>, look: Look, beside: RefObject<readonly Box[]>): Walked {
  const { lab, reach, again, waits, under, onList } = props;
  const { which, nth } = useWalking();
  const [goes, setGoes] = useState<Goes>(RESTS);
  const [said, setSaid] = useState("");
  const [stands, setStands] = useState<{ of: string; card: Spot; z: number } | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [form, setForm] = useState<string | null>(null);
  const stops = useMemo(() => (which ? stopsOf(which, lab, again) : null), [which, lab, again]);

  const scene = useMemo(() => (which ? sceneOf(lab, reach) : null), [which, lab, reach]);

  // the stage gives another one at each of its steps: the walk goes on all the same
  const list = useRef(onList);
  list.current = onList;
  useEffect(() => {
    useWalking.setState({ list: (of) => list.current(of) });
    return () => useWalking.setState({ list: null, which: null });
  }, []);

  // ---------- from one to the next ----------
  const caused = useRef(new Set<string>());
  const begun = useRef(0);
  const leave = useCallback(
    (words: string, home: Camera | null) => {
      if (home) map.current?.fly(home);
      const on = document.activeElement;
      if (on === document.body || on?.closest(".lm-say-walk, .lm-say-below")) document.querySelector<HTMLElement>(".lm-cv")?.focus({ preventScroll: true });
      setGoes(RESTS);
      setStands(null);
      setForm(null);
      setSaid(words);
      endWalk();
    },
    [map],
  );
  useEffect(() => {
    if (!which || !stops) return;
    // no ground to walk on yet: their names are there all the same
    if (!map.current) {
      endWalk();
      return list.current(which);
    }
    const anew = begun.current !== nth;
    begun.current = nth;
    if (anew) caused.current = new Set();
    const was = anew ? { ...RESTS, home: goes.home ?? map.current.camera(), since: lab.last?.n ?? 0 } : goes;
    if (lab.last && lab.last.source === "hand" && lab.last.n > was.since) for (const c of lab.last.changed) if (c.what === "changed" || c.what === "out") caused.current.add(c.id);
    const now = was.now && !was.passed.has(was.now.id) ? stops.find((s) => s.id === was.now!.id) : undefined;
    const to = now ?? nextOf(stops, was.passed, map.current.camera(), map.current.at().boxes, caused.current);
    if (!to) {
      const left = stops.filter((s) => was.passed.has(s.id)).length;
      return leave(left ? t("lab.says.walk.left", { n: left }) : t(DONE[which]), was.home);
    }
    if (!now) setForm(null);
    if (anew) setSaid("");
    if (anew || to !== was.now) setGoes({ ...was, now: to });
  }, [which, nth, stops, goes, lab, leave, map]);
  useEffect(() => {
    if (!said) return;
    const id = setTimeout(() => setSaid(""), SAYS);
    return () => clearTimeout(id);
  }, [said]);

  // ---------- to where one sees it with its card ----------
  const now = which ? goes.now : null;
  const id = now?.id;
  const fly = useRef<() => void>(() => undefined);
  fly.current = () => {
    const api = map.current;
    if (!now || !size || !api) return;
    const at = api.at();
    const things = now.points.flatMap((p) => at.boxes.get(p) ?? []);
    if (!things.length) return;
    const others = [...at.boxes].filter(([p]) => !now.points.includes(p)).map(([, b]) => b);
    const to = standAt(things, (z) => ({ things: others, names: [at.heart, ...(beside.current ?? []), ...(scene ? namesOn(look, scene, at, z) : [])] }), size, api.view());
    setStands({ of: now.id, card: to.card, z: to.camera.z });
    api.fly(to.camera);
  };
  const high = size?.h;
  useLayoutEffect(() => fly.current(), [id, high]);
  // the keyboard and the ear come along, unless somebody writes
  useEffect(() => {
    if (!id || document.activeElement?.closest("input, textarea, [contenteditable]")) return;
    document.querySelector<HTMLElement>(".lm-say-walk")?.focus({ preventScroll: true });
  }, [id]);
  const card = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const read = () => setSize((had) => (had && had.h === el.offsetHeight && had.w === el.offsetWidth ? had : { w: el.offsetWidth, h: el.offsetHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    seen.current?.disconnect();
    seen.current = ro;
  }, []);
  const seen = useRef<ResizeObserver | null>(null);
  useEffect(() => () => seen.current?.disconnect(), []);

  const home = goes.home;
  const stop = useCallback(() => leave("", home), [leave, home]);
  useEffect(() => {
    if (!which || under) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]"))) return;
      e.preventDefault();
      e.stopPropagation();
      stop();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [which, under, stop]);

  const stood = stands && stands.of === id ? stands.card : null;
  /** What it says is told on the card only where it cannot be read on the ground. */
  const tells = !!stood && now!.points.some((p) => stands!.z * look.card.text[scene?.things.get(p)?.tier ?? 2].size < READABLE);
  const next = () => now && setGoes((g) => ({ ...g, passed: new Set([...g.passed, now.id]) }));
  const left = stops ? stops.filter((s) => s.id !== id && !goes.passed.has(s.id)).length : 0;
  return {
    which,
    said,
    over: (at, scene, z) => {
      const things = now?.points.flatMap((p) => at.boxes.get(p) ?? []) ?? [];
      return (
        <>
          {things.map((b, i) => (
            <div key={i} className="lm-say-on" data-is={which} style={standsAt(b)} aria-hidden />
          ))}
          {which === "clash" && things.length === 2 && (
            <svg className="lm-say-ways" style={ZERO} aria-hidden>
              <path data-is="clash" d={pathOf(wayTo(things[0]!, things[1]!, namesOn(look, scene, at, z)))} />
            </svg>
          )}
        </>
      );
    },
    pins: (_see, at) => {
      const thing = now && at.boxes.get(now.points[0]!);
      if (!now || !which || !thing) return null;
      return (
        <Card key={now.id} box={card} at={stood ?? mid(thing)} shown={!!stood} tells={tells} which={which} stop={now} props={props} left={left} form={form} onForm={setForm} onNext={next} onAsked={() => leave("", null)} waits={waits} />
      );
    },
    bar: (see, at) => {
      if (!which || !now) return null;
      const things = now.points.flatMap((p) => at.boxes.get(p) ?? []);
      const away = !!stood && !things.some((b) => inView(see.camera, see.view, b) || boxToScreen(see.camera, see.view, b).w > see.view.size.w);
      return (
        <>
          {away && (
            <button type="button" onClick={() => fly.current()}>
              {t("lab.says.walk.to")}
            </button>
          )}
          <button type="button" onClick={() => onList(which)}>
            {t("lab.says.walk.all")}
          </button>
          <button type="button" onClick={stop}>
            {t("lab.says.walk.stop")}
          </button>
        </>
      );
    },
  };
}

const names = (lab: Lab, ids: readonly string[]) => ids.flatMap((id) => nameOf(lab, id) ?? []);
const listed = (all: readonly string[]) => andList(all.map((n) => `“${isolated(n)}”`));

/** Why one is here, as sentences. */
export function whyOf(which: WalkOf, stop: Stop, lab: Lab): string[] {
  if (which === "clash") return stop.why ? [stop.why] : [];
  if (which === "drafts") return [];
  const gone = names(lab, stop.about.filter((id) => !pointOf(lab, id)));
  const changed = names(lab, stop.about.filter((id) => pointOf(lab, id)));
  return [...(gone.length ? [t("lab.says.walk.gone", { n: gone.length, names: listed(gone) })] : []), ...(changed.length ? [t("lab.says.walk.changed", { n: changed.length, names: listed(changed) })] : [])];
}

interface CardProps {
  box: (el: HTMLDivElement | null) => void;
  at: Spot;
  shown: boolean;
  tells: boolean;
  which: WalkOf;
  stop: Stop;
  props: ViewProps;
  left: number;
  form: string | null;
  onForm: (id: string | null) => void;
  onNext: () => void;
  onAsked: () => void;
  waits: boolean;
}
function Card({ box, at, shown, tells, which, stop, props, left, form, onForm, onNext, onAsked, waits }: CardProps) {
  const { lab, was, onHolds, onKeep, onChange, onAbout } = props;
  const meant = useSettled(`${stop.id}:${shown}`);
  const points = stop.points.flatMap((id) => pointOf(lab, id) ?? []);
  const why = whyOf(which, stop, lab);
  const press = (does: () => void) => (e: MouseEvent) => {
    if (e.detail > 1 || waits || !shown || !meant(e)) return;
    does();
  };
  const act = (words: MessageKey, does: () => void, main = false) => (
    <button type="button" data-main={main ? "" : undefined} aria-disabled={waits || undefined} onClick={press(does)}>
      {t(words)}
    </button>
  );
  const writes = (p: LabPoint) => (
    <Reword
      of={p}
      waits={waits}
      says={{ name: t("lab.says.walk.name", { name: p.name }), text: t("lab.says.walk.text", { name: p.name }), save: t("lab.says.walk.save"), stay: t("lab.says.walk.stay") }}
      onDone={(words, text) => {
        const change = reword(p, words, text);
        if (!change) return onForm(null);
        void onChange([change]).then((round) => {
          if (!round) return false;
          onForm(null);
          // other words do not settle a clash by themselves: whether they do is hers to say, so one goes on
          if (which === "clash") onNext();
          return true;
        });
      }}
      onLeave={() => onForm(null)}
    />
  );
  return (
    <Pinned at={at} className="lm-say-walk" data-is={which} data-hold="" role="group" tabIndex={-1} aria-label={[t(HEAD[which]), ...points.map((p) => p.name), ...why].join(". ")} style={{ inlineSize: WIDE, visibility: shown ? undefined : "hidden" }}>
      <div ref={box} className="lm-say-walk__in">
        <small className="lm-say-walk__head">
          <b>{t(HEAD[which])}</b>
          <span>{left ? t("lab.says.walk.more", { n: left }) : t("lab.says.walk.last")}</span>
        </small>
        {which === "clash" && why.map((line) => <p key={line} dir="auto">{line}</p>)}
        {points.map((p, i) => (
          <Fragment key={p.id}>
            <div className="lm-say-walk__of">
              <b dir="auto">{p.name}</b>
              {which === "clash" && form !== p.id && act(i ? "lab.says.walk.that" : "lab.says.walk.this", () => onForm(p.id))}
              {tells && saysMore(p) && form !== p.id && <span dir="auto" title={p.text}>{p.text}</span>}
            </div>
            {form === p.id && writes(p)}
          </Fragment>
        ))}
        {which !== "clash" && why.map((line) => <p key={line} dir="auto">{line}</p>)}
        {which === "again" && (
          <dl>
            {besides(lab, was, stop.about).map((s) => (
              <div key={`${s.of}/${s.is}`}>
                <dt>{t(SIDE[s.is])}</dt>
                <dd dir="auto">
                  {s.words.map((w, i) => (
                    <Fragment key={i}>
                      {i ? " " : null}
                      {w.own ? <b>{w.words}</b> : w.words}
                    </Fragment>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {form && which !== "clash" ? null : (
          <span className="lm-say-walk__do">
            {which === "again" && act("lab.says.walk.holds", () => onHolds([stop.id]), true)}
            {which === "again" && act("lab.says.walk.change", () => onForm(stop.id))}
            {which === "drafts" && act("lab.says.walk.keep", () => onKeep([stop.id], true), true)}
            {which === "drafts" && act("lab.says.walk.leave", () => onKeep([stop.id], false))}
            {which === "clash" &&
              act("lab.says.walk.ask", () => {
                onAsked();
                for (const id of stop.points) onAbout(id);
              })}
            {act("lab.says.walk.next", onNext)}
          </span>
        )}
      </div>
    </Pinned>
  );
}
