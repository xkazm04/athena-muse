// The place intake (FRAMEWORK §5): the person confirms things where they are. Two views:
//   pin     an offline map drawn from the material (streets, parks, rings, labels; no tiles, no network)
//           with the person's place pinned, and the building floor by floor. Moving the pin (a click, or
//           the arrows while the map has focus), a floor or the lift makes it a correction: the answer is
//           then the material's `changed` option, else the suggestion. Marks and floor travel as payload.
//   papers  the options as papers to tick: the answer is the papers the person has; a missing one shows
//           the step it adds. Required papers stay ticked.
// The map's coordinates are the material's own (x east, y south) and do not mirror under Arabic.

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import type { KindPayload, MaterialItem, MaterialMark, Question } from "../../../lib/contract";
import { PickedBy } from "../../consult/Voices";
import { t } from "../../locale/t";
import { CutText } from "../../shell/parts";
import { Lock, useKindKeys } from "../parts";
import { registerKind, type KindProps } from "../registry";
import { sameValues } from "../rules";
import "./place.css";

// ---------- the material ----------

export interface PlaceMap {
  /** viewBox: x, y, width, height */
  box: [number, number, number, number];
  streets?: { d: string; major?: boolean }[];
  parks?: string[];
  blocks?: string[];
  rings?: number[];
  labels?: { x: number; y: number; text: string; street?: boolean }[];
  footprint?: string;
  aria?: string;
  note?: string;
  credit?: string;
}

export interface PlaceFloors {
  n: number;
  at: number;
  lift?: boolean;
  ground?: string;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";

/** The map in the material, if it is drawable. */
export function mapOf(q: Question): PlaceMap | null {
  const m = q.material?.extra?.map as Partial<PlaceMap> | undefined;
  if (!m || !Array.isArray(m.box) || m.box.length !== 4 || !m.box.every(num)) return null;
  return {
    box: m.box as PlaceMap["box"],
    streets: Array.isArray(m.streets) ? m.streets.filter((s) => s && str(s.d)) : [],
    parks: Array.isArray(m.parks) ? m.parks.filter(str) : [],
    blocks: Array.isArray(m.blocks) ? m.blocks.filter(str) : [],
    rings: Array.isArray(m.rings) ? m.rings.filter(num) : [],
    labels: Array.isArray(m.labels) ? m.labels.filter((l) => l && num(l.x) && num(l.y) && str(l.text)) : [],
    ...(str(m.footprint) ? { footprint: m.footprint } : {}),
    ...(str(m.aria) ? { aria: m.aria } : {}),
    ...(str(m.note) ? { note: m.note } : {}),
    ...(str(m.credit) ? { credit: m.credit } : {}),
  };
}

export function floorsOf(q: Question): PlaceFloors | null {
  const f = q.material?.extra?.floors as Partial<PlaceFloors> | undefined;
  if (!f || !num(f.n) || f.n < 1 || !num(f.at)) return null;
  return { n: Math.min(12, Math.round(f.n)), at: Math.max(1, Math.min(Math.round(f.n), Math.round(f.at))), lift: !!f.lift, ...(str(f.ground) ? { ground: f.ground } : {}) };
}

const placed = (i: MaterialItem): i is MaterialItem & { at: [number, number] } => Array.isArray(i.at) && i.at.length >= 2 && num(i.at[0]) && num(i.at[1]);

/** The item the person moves: the material's `pin`, else the first item of group `you`, else the first placed. */
function pinItem(q: Question): (MaterialItem & { at: [number, number] }) | null {
  const items = (q.material?.items ?? []).filter(placed);
  const id = q.material?.extra?.pin;
  return items.find((i) => i.id === id) ?? items.find((i) => i.group === "you") ?? items[0] ?? null;
}

/** SVG text and marks keep their size on screen whatever the viewBox: --u is viewBox units per pixel. */
function useUnit(ref: RefObject<SVGSVGElement>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => {
      const vb = el.viewBox?.baseVal;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!vb || !w || !h || !vb.width) return;
      const k = Math.max(w / vb.width, h / vb.height);
      el.style.setProperty("--u", (1 / k).toFixed(4));
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}

/** The map alone: streets, parks, rings, labels and the placed items. Shared with the map archetype. */
export function MapDrawing({
  map,
  items,
  pin,
  you,
  svgRef,
  className,
  label,
  onClick,
}: {
  map: PlaceMap;
  items: (MaterialItem & { at: [number, number] })[];
  pin: [number, number] | null;
  you: string | null;
  svgRef?: RefObject<SVGSVGElement>;
  className?: string;
  label?: string;
  onClick?: (e: ReactMouseEvent<SVGSVGElement>) => void;
}) {
  const own = useRef<SVGSVGElement>(null);
  const ref = svgRef ?? own;
  useUnit(ref);
  return (
    <svg
      ref={ref}
      className={className ?? "jr-place__geo"}
      viewBox={map.box.join(" ")}
      preserveAspectRatio="xMidYMid slice"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onClick={onClick}
    >
      {map.parks?.map((d, i) => <path key={`p${i}`} className="pk" d={d} />)}
      {map.blocks?.map((d, i) => <path key={`b${i}`} className="bd" d={d} />)}
      {map.streets?.map((s, i) => <path key={`s${i}`} className={s.major ? "av" : "rd"} d={s.d} />)}
      {map.rings?.map((r) => <circle key={`r${r}`} className="rg" cx={pin?.[0] ?? 0} cy={pin?.[1] ?? 0} r={r} />)}
      {items
        .filter((i) => i.id !== you)
        .map((i) => (
          <circle key={i.id} className="dt" cx={i.at[0]} cy={i.at[1]}>
            <title>{i.detail ? `${i.label} · ${i.detail}` : i.label}</title>
          </circle>
        ))}
      {map.labels?.map((l, i) => (
        <text key={`l${i}`} className={l.street ? "lb st" : "lb"} x={l.x} y={l.y} textAnchor="middle">
          {l.text}
        </text>
      ))}
      {map.footprint ? <path className="fp" d={map.footprint} /> : null}
      {pin ? (
        <g className="pn" transform={`translate(${pin[0]} ${pin[1]})`}>
          <g className="pn__s">
            <circle className="p1" r={26} />
            <circle className="p2" r={26} />
            <path className="pd" d="M0 -15 15 0 0 15 -15 0Z" />
          </g>
        </g>
      ) : null}
    </svg>
  );
}

// ---------- pin ----------

interface PinState {
  at: [number, number] | null;
  floor: number | null;
  lift: boolean;
}

function startOf(q: Question, payload: KindPayload | undefined): PinState {
  const you = pinItem(q);
  const f = floorsOf(q);
  const mark = payload?.marks?.find((m) => m.item === you?.id);
  const extra = payload?.extra ?? {};
  return {
    at: mark ? [mark.x, mark.y] : you ? [you.at[0], you.at[1]] : null,
    floor: f ? (num(extra.floor) ? extra.floor : f.at) : null,
    lift: f ? (typeof extra.lift === "boolean" ? extra.lift : !!f.lift) : false,
  };
}

export function PinKind({ q, payload, suggest, busy, preview, answer, say }: KindProps) {
  const map = useMemo(() => mapOf(q), [q]);
  const floors = useMemo(() => floorsOf(q), [q]);
  const you = useMemo(() => pinItem(q), [q]);
  const items = useMemo(() => (q.material?.items ?? []).filter(placed), [q]);
  const changedTo = str(q.material?.extra?.changed) ? (q.material!.extra!.changed as string) : (q.options.find((o) => !suggest.includes(o.value) && !o.locked)?.value ?? null);
  const [st, setSt] = useState<PinState>(() => startOf(q, payload));
  const svg = useRef<SVGSVGElement>(null);
  const moved = !!you && !!st.at && (st.at[0] !== you.at[0] || st.at[1] !== you.at[1]);
  const corrected = moved || (!!floors && (st.floor !== floors.at || st.lift !== !!floors.lift));
  const values = corrected && changedTo ? [changedTo] : [...suggest];
  const option = q.options.find((o) => o.value === values[0]);

  const update = (next: PinState) => {
    setSt(next);
    const m = !!you && !!next.at && (next.at[0] !== you.at[0] || next.at[1] !== you.at[1]);
    const c = m || (!!floors && (next.floor !== floors.at || next.lift !== !!floors.lift));
    const v = c && changedTo ? [changedTo] : [...suggest];
    preview(sameValues(v, suggest) ? null : v);
  };

  const payloadOf = (): KindPayload => {
    const marks: MaterialMark[] = moved && you && st.at ? [{ item: you.id, x: Math.round(st.at[0]), y: Math.round(st.at[1]) }] : [];
    return {
      ...(marks.length ? { marks } : {}),
      ...(floors ? { extra: { floor: st.floor, lift: st.lift } } : {}),
    };
  };
  const go = () => {
    if (!busy) answer(values, payloadOf());
  };

  const nudge = (dx: number, dy: number) => {
    if (!st.at || !map) return;
    const step = map.box[2] / 40;
    const [x0, y0, w, h] = map.box;
    const x = Math.max(x0, Math.min(x0 + w, st.at[0] + dx * step));
    const y = Math.max(y0, Math.min(y0 + h, st.at[1] + dy * step));
    update({ ...st, at: [Math.round(x), Math.round(y)] });
  };
  const setFloor = (f: number) => floors && update({ ...st, floor: Math.max(1, Math.min(floors.n, f)) });
  const toggleLift = () => floors && update({ ...st, lift: !st.lift });

  useKindKeys((e) => {
    if (e.key === "Enter") {
      go();
      return true;
    }
    const onMap = document.activeElement?.closest?.(".jr-place__map") != null;
    if (onMap && e.key.startsWith("Arrow")) {
      // the map does not mirror: right is east under every locale
      nudge(e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
      return true;
    }
    const n = Number(e.key);
    if (floors && Number.isInteger(n) && n >= 1 && n <= Math.min(9, floors.n)) {
      setFloor(n);
      return true;
    }
    if (floors && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      setFloor((st.floor ?? floors.at) + (e.key === "ArrowUp" ? 1 : -1));
      return true;
    }
    if (floors && e.key.toLowerCase() === "l") {
      toggleLift();
      return true;
    }
    return false;
  });

  const onMapClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    const el = svg.current;
    if (!el || !map || busy) return;
    let p: [number, number] | null = null;
    const ctm = typeof el.getScreenCTM === "function" ? el.getScreenCTM() : null;
    if (ctm && typeof el.createSVGPoint === "function") {
      const pt = el.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const r = pt.matrixTransform(ctm.inverse());
      p = [Math.round(r.x), Math.round(r.y)];
    }
    if (!p) return;
    update({ ...st, at: p });
    say(t("journey.place.pinMoved"));
  };

  const reset = () => {
    const s = startOf(q, undefined);
    setSt(s);
    preview(null);
  };

  return (
    <div className="jr-place jr-place--pin" data-corrected={corrected ? "" : undefined}>
      {map ? (
        <div className="jr-place__map" role="group" tabIndex={0} aria-label={t("journey.place.mapLabel", { name: you?.label ?? t("journey.place.you") })} aria-describedby={map.note ? `${q.id}-note` : undefined}>
          <MapDrawing map={map} items={items} pin={st.at} you={you?.id ?? null} svgRef={svg} label={map.aria ?? t("journey.place.map")} onClick={onMapClick} />
          <div className="jr-place__cap">
            <b>{you?.label ?? t("journey.place.you")}</b>
            {map.note ? <span id={`${q.id}-note`}>{map.note}</span> : null}
          </div>
          {map.credit ? <span className="jr-place__credit">{map.credit}</span> : null}
          <span className="jr-place__hint">{t("journey.place.mapKeys")}</span>
        </div>
      ) : null}
      {floors ? (
        <div className="jr-place__bld" data-lift={st.lift ? "" : undefined} style={{ ["--f" as string]: st.floor ?? floors.at, ["--n" as string]: floors.n }}>
          <h5>{t("journey.place.whichFloor")}</h5>
          <div className="jr-place__house">
            <div className="jr-place__floors" role="radiogroup" aria-label={t("journey.place.floors")}>
              {Array.from({ length: floors.n }, (_, i) => floors.n - i).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  className="jr-place__fl"
                  aria-checked={st.floor === f}
                  disabled={busy}
                  onClick={() => setFloor(f)}
                  onMouseEnter={() => {
                    const v = changedTo && f !== floors.at ? [changedTo] : null;
                    if (!corrected) preview(v);
                  }}
                  onMouseLeave={() => !corrected && preview(null)}
                >
                  <b>{t("journey.place.floor", { n: f })}</b>
                  <span className="jr-place__win" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {st.floor === f ? <CutText className="jr-place__you" text={you?.label ?? t("journey.place.you")} /> : null}
                </button>
              ))}
              <div className="jr-place__gf">{floors.ground ?? t("journey.place.ground")}</div>
            </div>
            <div className="jr-place__shaft" aria-hidden="true">
              <i />
            </div>
          </div>
          <button type="button" role="switch" className="jr-place__lift" aria-checked={st.lift} disabled={busy} onClick={toggleLift}>
            <i className="jr-place__toggle" aria-hidden="true" />
            <span>{t("journey.place.lift")}</span>
          </button>
        </div>
      ) : null}
      <div className="jr-place__foot">
        <div className="jr-place__cons">
          <b>{option?.short ?? option?.label ?? ""}</b>
          <span>{corrected ? t("journey.place.corrected") : t("journey.place.asRead")}</span>
        </div>
        {corrected ? (
          <button type="button" className="jr-place__reset" disabled={busy} onClick={reset}>
            {t("journey.place.reset")}
          </button>
        ) : null}
        <button type="button" className="jr-go jr-place__go" disabled={busy} onClick={go}>
          {corrected ? t("journey.place.useCorrection") : t("journey.place.confirm")}
        </button>
      </div>
    </div>
  );
}

// ---------- papers ----------

const field = (i: MaterialItem | undefined, k: string): string => i?.fields?.[k] ?? "";

export function PapersKind({ q, value, suggest, busy, preview, answer, say }: KindProps) {
  const papers = useMemo(() => q.options.filter((o) => !o.locked), [q]);
  const locked = useMemo(() => q.options.filter((o) => o.locked), [q]);
  const items = useMemo(() => new Map((q.material?.items ?? []).map((i) => [i.id, i])), [q]);
  const required = papers.filter((o) => o.required).map((o) => o.value);
  const base = value ?? suggest;
  const [have, setHave] = useState<string[]>(() => [...new Set([...required, ...base])]);

  const flip = (list: string[], v: string): string[] => {
    if (required.includes(v)) return list;
    return list.includes(v) ? list.filter((x) => x !== v) : papers.map((o) => o.value).filter((x) => x === v || list.includes(x));
  };
  const show = (next: string[]) => preview(sameValues(next, base) ? null : next);
  const toggle = (v: string) => {
    if (required.includes(v)) {
      say(t("journey.place.papers.required", { name: papers.find((o) => o.value === v)?.label ?? v }));
      return;
    }
    const next = flip(have, v);
    setHave(next);
    show(next);
  };
  const go = () => {
    if (!busy) answer(papers.map((o) => o.value).filter((v) => have.includes(v)));
  };

  useKindKeys((e) => {
    if (e.key === "Enter") {
      go();
      return true;
    }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= papers.length) {
      toggle(papers[n - 1]!.value);
      return true;
    }
    return false;
  });

  const missing = papers.filter((o) => !have.includes(o.value));
  const gated = missing.filter((o) => field(items.get(o.value), "gate")).length;

  return (
    <div className="jr-place jr-place--papers">
      <ul className="jr-place__papers" aria-label={q.ask}>
        {papers.map((o, i) => {
          const it = items.get(o.value);
          const on = have.includes(o.value);
          return (
            <li key={o.value}>
              <button
                type="button"
                className="jr-place__paper"
                data-st={on ? "have" : "miss"}
                aria-pressed={on}
                aria-label={t(on ? "journey.place.papers.haveLabel" : "journey.place.papers.missLabel", { name: o.label, n: i + 1 })}
                disabled={busy}
                onClick={() => toggle(o.value)}
                onMouseEnter={() => preview(sameValues(flip(have, o.value), base) ? null : flip(have, o.value))}
                onMouseLeave={() => show(have)}
                onFocus={() => preview(sameValues(flip(have, o.value), base) ? null : flip(have, o.value))}
                onBlur={() => show(have)}
              >
                <span className="jr-place__pk" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="jr-place__pt">
                  <b>{o.label}</b>
                  <small>{o.detail ?? it?.detail ?? ""}</small>
                </span>
                <span className="jr-place__padd">
                  <span className="jr-place__ps">{on ? t("journey.place.papers.have") : t("journey.place.papers.missing")}</span>
                  {on ? (
                    <small>{field(it, "have") || t("journey.place.papers.nothingToDo")}</small>
                  ) : (
                    <>
                      {field(it, "step") ? <span>＋ {field(it, "step")}</span> : null}
                      {field(it, "when") ? <small>{field(it, "when")}</small> : null}
                      {field(it, "gate") ? <Lock title={field(it, "gate")} /> : null}
                    </>
                  )}
                  {o.required ? <small className="jr-place__req">{t("journey.place.papers.needed")}</small> : null}
                  <PickedBy option={o.value} />
                </span>
              </button>
            </li>
          );
        })}
        {locked.map((o) => (
          <li key={o.value}>
            <div className="jr-place__paper" data-locked="" title={o.locked}>
              <Lock title={o.locked} />
              <span className="jr-place__pt">
                <b>{o.label}</b>
                <small>{o.locked}</small>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="jr-place__sum" role="status">
        <small>{t("journey.place.papers.then")}</small>
        <b>{missing.length ? t("journey.place.papers.steps", { n: missing.length }) : t("journey.place.papers.none")}</b>
        <span>{gated ? t("journey.place.papers.gated", { n: gated }) : t("journey.place.papers.free")}</span>
        <button type="button" className="jr-go jr-place__go" disabled={busy} onClick={go}>
          {t("journey.place.papers.use")}
        </button>
      </div>
    </div>
  );
}

/** A place question with no view named: the map when it brings one, else the papers. */
export function PlaceKind(props: KindProps) {
  return mapOf(props.q) || floorsOf(props.q) ? <PinKind {...props} /> : <PapersKind {...props} />;
}

let done = false;

export function registerPlace(): void {
  if (done) return;
  done = true;
  registerKind("place.pin", { Component: PinKind, side: true });
  registerKind("place.papers", { Component: PapersKind, side: true });
  registerKind("place", { Component: PlaceKind, side: true });
}
