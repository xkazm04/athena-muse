// The way into the four places of Athena's page (ADR 0228): four pictures, none like another, each drawn from what is in it.
// Her days are a range of months, the one she is in in front. What she keeps for the projects grows in a garden, a plant for
// each and a light for each thing. What she knows of the person are lights in a head. The two of them are two threads that
// are one, held where they agreed on something. What is hers is cool, what is the person's is amber.

import { type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AthenaIn } from "../../../../main/route";
import { useMain } from "../../../../main/store";
import { useStand } from "../../../athenas/known";
import { useKept } from "../../../avatar/now";
import { motifOf, some } from "../../../her/motifs";
import { t } from "../../../locale/t";
import { goTo, Teach, usePlaces } from "../kit";
import { type Day, dayKey, openingOf } from "../model";
import { useAthena } from "../store";
import { dayName } from "../words";
import { type At, braidOf, gardenOf, HEAD_MOST, HEAD_PLACES, headPath, joinsOf, monthsOf, rangeOf } from "./draw";

export const PLACES: readonly AthenaIn[] = ["days", "projects", "you", "us"];
export const NAME = { days: "athena.days", projects: "athena.projects", you: "athena.you", us: "athena.us" } as const;

interface Box {
  w: number;
  h: number;
}
/** How large the picture is, in px: it is drawn for that size, not stretched to it. */
export function useBox(ref: RefObject<Element>, first: Box): Box {
  const [box, setBox] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w && h) setBox((had) => (had.w === w && had.h === h ? had : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const sees = new ResizeObserver(read);
    sees.observe(el);
    return () => sees.disconnect();
  }, [ref]);
  return box;
}

/** What each says now, in one line; "" while it is not known. `needs`: something in it waits for the person. */
function useLines(days: ReadonlyMap<string, Day>, now: number): Record<AthenaIn, { line: string; needs?: boolean }> {
  const [pages, sums, facts, kept] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts), useAthena((s) => s.kept)];
  const spaces = useMain((s) => s.spaces);
  const places = usePlaces();
  const reading = (part: { problem: string }) => ({ line: part.problem || t("athena.reading") });
  const ofDays = () => {
    if (!pages.data || !sums.data) return reading(pages.data ? sums : pages);
    const page = pages.data.rows[0];
    const last = [...days.values()].filter((d) => d.did).sort((a, b) => b.key.localeCompare(a.key))[0];
    if (last?.waiting && (!page || last.key >= page.day)) return { line: t("athena.days.waits"), needs: true };
    // a page of long ago says nothing of now
    if (page && (!last || page.day >= last.key)) return { line: t("athena.scene.day", { day: dayName(page.day, now), words: openingOf(page.page) }) };
    if (!last) return { line: t("athena.days.none") };
    const names = last.spaces.flatMap((id) => places.find((s) => s.id === id)?.name ?? []);
    return { line: names.length ? t("athena.days.last", { n: names.length, name: names[0]! }) : t("athena.days.last.us") };
  };
  const n = spaces.reduce((a, s) => a + s.counts.facts, 0);
  const always = facts.data?.standing?.length ?? 0;
  const known = (facts.data?.total ?? 0) - always;
  return {
    days: ofDays(),
    projects: !kept.data ? reading(kept) : { line: n ? t("athena.scene.projects", { n, of: t("athena.scene.projects.of", { n: spaces.filter((s) => s.counts.facts).length }) }) : t("athena.projects.none.short") },
    you: !facts.data ? reading(facts) : { line: known > 0 ? t("athena.scene.you", { n: known }) : t("athena.you.none.short") },
    us: !facts.data ? reading(facts) : { line: always ? t("athena.scene.us", { n: always }) : t("athena.us.none") },
  };
}

/** The four of them, as large as the page. */
export function Scenes({ days, now, isNew }: { days: ReadonlyMap<string, Day>; now: number; isNew: boolean }) {
  const lines = useLines(days, now);
  const draw: Record<AthenaIn, ReactNode> = { days: <Range days={days} today={dayKey(now)} waits={!!lines.days.needs} />, projects: <Garden />, you: <Head />, us: <Threads /> };
  return (
    <>
      <nav className="lm-ath-scenes" aria-label={t("athena.places")}>
        {PLACES.map((k) => (
          <button key={k} type="button" className="lm-ath-scene" data-theme={k} data-yours={k === "you" || k === "us" ? "" : undefined} onClick={() => goTo({ in: k })}>
            {draw[k]}
            <span>
              <b>{t(NAME[k])}</b>
              <small dir="auto" data-needs={lines[k].needs ? "" : undefined}>
                {lines[k].line}
              </small>
            </span>
          </button>
        ))}
      </nav>
      <div className="lm-ath-below">
        <Teach lead={isNew ? t("athena.new") : undefined} />
      </div>
    </>
  );
}

/** A picture and its size: what it draws is given that. */
function Picture({ of, first, children }: { of: string; first: Box; children: (box: Box) => ReactNode }) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useBox(ref, first);
  return (
    <svg ref={ref} className="lm-ath-pic" data-of={of} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true" focusable="false">
      {children(box)}
    </svg>
  );
}

/** What she is made of, one of it: it passes over her days. */
function useOneOfHer(): string {
  const { who } = useStand(useKept().form);
  return motifOf(who).flies;
}

const MONTHS = 12;
/** Those that fly over the range: where, in shares of the picture, how they are turned, and how large. */
const FLOCK: readonly (readonly [number, number, number, number])[] = [
  [0.47, 0.21, -9, 0.95],
  [0.52, 0.15, -14, 0.7],
  [0.555, 0.235, -5, 0.6],
  [0.6, 0.125, -12, 0.5],
  [0.42, 0.27, -4, 0.55],
];
function Range({ days, today, waits }: { days: ReadonlyMap<string, Day>; today: string; waits: boolean }) {
  const one = useOneOfHer();
  const months = useMemo(() => monthsOf(days, today, MONTHS), [days, today]);
  return (
    <Picture of="days" first={{ w: 840, h: 370 }}>
      {({ w, h }) => {
        const { ridges, now } = rangeOf(months, today, w, h);
        const moon = Math.min(w * 0.12, h * 0.25);
        return (
          <>
            <circle className="lm-ath-moon" cx={w * 0.76} cy={h * 0.36} r={moon} />
            <g className="lm-ath-dust">
              {Array.from({ length: 46 }, (_, i) => (
                <circle key={i} cx={w * some(i, 1)} cy={h * 0.46 * some(i, 2)} r={0.5 + 0.9 * some(i, 3)} opacity={0.25 + 0.6 * some(i, 4)} />
              ))}
            </g>
            <g className="lm-ath-flock">
              {FLOCK.map(([x, y, a, s], i) => (
                <path key={i} d={one} transform={`translate(${(x * w).toFixed(1)} ${(y * h).toFixed(1)}) rotate(${a}) scale(${s})`} />
              ))}
            </g>
            {ridges.map((r) => (
              <g key={r.key} className="lm-ath-ridge">
                <path className="lm-ath-ridge__body" d={r.body} />
                <path className="lm-ath-ridge__line" d={r.line} style={{ strokeOpacity: 0.14 + 0.76 * r.near ** 1.6, strokeWidth: 0.8 + r.near }} />
                <Lights at={r.lights} r={0.9 + 1.3 * r.near} dim={0.3 + 0.7 * r.near} />
              </g>
            ))}
            <g className="lm-ath-now" data-waits={waits || undefined}>
              <path d={`M${now[0].toFixed(1)} ${now[1].toFixed(1)}V${h}`} />
              <circle cx={now[0]} cy={now[1]} r="13" />
              <circle cx={now[0]} cy={now[1]} r="4.5" />
            </g>
          </>
        );
      }}
    </Picture>
  );
}

function Lights({ at, r, dim = 1 }: { at: readonly At[]; r: number; dim?: number }) {
  return (
    <g className="lm-ath-lights" style={{ opacity: dim }}>
      {at.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 3.4} />
          <circle cx={x} cy={y} r={r} />
        </g>
      ))}
    </g>
  );
}

function Garden() {
  const spaces = useMain((s) => s.spaces);
  const projects = useMemo(() => spaces.map((s) => ({ id: s.id, n: s.counts.facts })), [spaces]);
  return (
    <Picture of="projects" first={{ w: 360, h: 276 }}>
      {({ w, h }) => {
        const ground = h * 0.7;
        return (
          <>
            <path className="lm-ath-ground" d={`M0 ${ground}H${w}`} />
            {gardenOf(projects, w, ground, h * 0.58).map((p) => (
              <g key={p.id} className="lm-ath-plant" data-bare={p.bare || undefined}>
                <path className="lm-ath-plant__stem" d={p.stems} />
                <path className="lm-ath-plant__leaf" d={p.leaves} />
                <Lights at={p.lights} r={2.1} />
              </g>
            ))}
          </>
        );
      }}
    </Picture>
  );
}

function Head() {
  const facts = useAthena((s) => s.facts.data);
  const always = facts?.standing?.length ?? 0;
  const n = Math.min(HEAD_MOST, facts ? facts.total : 0);
  return (
    <Picture of="you" first={{ w: 456, h: 660 }}>
      {({ w, h }) => {
        const by = Math.min((w * 0.94) / 108, (h * 0.86) / 128);
        const [x, y] = [w * 0.5 - 60 * by, h * 0.9 - 128 * by];
        const lit = HEAD_PLACES.slice(0, n).map(([u, v]): At => [x + u * by, y + v * by]);
        return (
          <>
            {[5, 3.2, 1.6].map((far, i) => (
              <path key={far} className="lm-ath-round" d={headPath(x - far * by * 0.9, y - far * by * 1.6, by * (1 + far * 0.018))} style={{ opacity: 0.1 + 0.08 * i }} />
            ))}
            <path className="lm-ath-round" data-first="" d={headPath(x, y, by)} />
            <g className="lm-ath-dust">
              {HEAD_PLACES.slice(n).map(([u, v], i) => (
                <circle key={i} cx={x + u * by} cy={y + v * by} r="1.1" opacity="0.5" />
              ))}
            </g>
            <path className="lm-ath-joins" d={joinsOf(lit).map(([[ax, ay], [bx, by_]]) => `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by_.toFixed(1)}`).join("")} />
            <Lights at={lit.slice(always)} r={2} />
            {/* what always holds is what she sees first */}
            <Lights at={lit.slice(0, always)} r={3.6} />
          </>
        );
      }}
    </Picture>
  );
}

/** They cross at least so often, and at most. */
const TURNS = [5, 9] as const;
function Threads() {
  const n = useAthena((s) => s.facts.data?.standing?.length ?? 0);
  return (
    <Picture of="us" first={{ w: 466, h: 276 }}>
      {({ w, h }) => {
        const turns = Math.max(TURNS[0], Math.min(TURNS[1], n));
        return <Woven w={w} h={h * 0.78} turns={turns} held={n} />;
      }}
    </Picture>
  );
}

/** The two threads, and a light where something holds them. */
export function Woven({ w, h, turns, held, begins }: Box & { turns: number; held: number; begins?: number }) {
  const { lays, knots } = useMemo(() => braidOf(w, h, turns, begins), [w, h, turns, begins]);
  return (
    <>
      {lays.map((lay, i) => (
        <g key={i} className="lm-ath-hair" data-whose={lay.whose}>
          {lay.over ? <path className="lm-ath-hair__over" d={lay.over} /> : null}
          {lay.hairs.map((d, k) => (
            <path key={k} d={d} style={{ opacity: 0.35 + 0.65 * (1 - Math.abs(k - (lay.hairs.length - 1) / 2) / lay.hairs.length) }} />
          ))}
        </g>
      ))}
      <Lights at={knots.slice(0, held)} r={3} />
    </>
  );
}
