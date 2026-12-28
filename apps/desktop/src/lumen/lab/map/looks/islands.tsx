// The design as an atlas: each area a land with a coast of its own, the decisions much stands on its cities, the others
// set in fields below them, a road from each to what it rests on, and open water around the name in the middle. The
// lines of depth hold the lands together; a route over the water is drawn only for what somebody looks at.
// Where all of it stands is islands/plan.ts, the shores islands/coast.ts, the roads islands/roads.ts.

import { memo, useMemo, type CSSProperties } from "react";
import { mid } from "../../../canvas/camera";
import type { Box } from "../../../canvas/types";
import type { Arrangement, Lit, Look } from "../look";
import type { Scene, Tier } from "../scene";
import { coastOf } from "./islands/coast";
import { BEARS, CARD, CITY, HEART, RING, STEPS, NAME_LEAST, NAME_MOST, arrange, linesIn, nameBox, nameLines, nameSize } from "./islands/plan";
import { roadsOf } from "./islands/roads";
import { WORDS } from "./islands/words";
import "./islands.css";

const letters = (size: number, line: number, weight: number) => ({ size, line, weight });
const NAME: Readonly<Record<Tier, ReturnType<typeof letters>>> = { 0: letters(46, 52, 600), 1: letters(20, 26, 600), 2: letters(20, 26, 500) };
const TEXT = letters(16, 24, 400);

const hued = (hue: number | null | undefined) => ({ "--lm-hue": hue ?? 0 }) as CSSProperties;

/** The world has no reading direction, so what is drawn over all of it begins at its zero in every language. */
const ZERO: CSSProperties = { left: 0, top: 0, width: 1, height: 1 };
/** Sizes of type are px of the world: the same ones the cards were measured with (measure.ts), handed to the sheet. The
 *  serif of the dusk is narrower and is set larger on the same lines. */
const type = (of: Record<string, number>): CSSProperties => Object.fromEntries(Object.entries(of).map(([k, v]) => [k, `${Math.round(v * 10) / 10}px`]));
const SERIF = 1.13;
/** A city's name while its text is not read yet: from there on its area's name leads. */
const CITY_MID = 58;
/** How many stand in an area, beside its name. */
const COUNT_SIZE = 74;

/** The lands and their roads: drawn once for a design, never again for a step of the camera. */
const Sheet = memo(function Sheet({ scene, at }: { scene: Scene; at: Arrangement }) {
  const coast = useMemo(
    () =>
      coastOf(
        scene.areas.map((a) => {
          const place = at.areas.get(a.id);
          const own = a.things.flatMap((id) => at.boxes.get(id) ?? []);
          return { id: a.id, hue: a.hue, boxes: place ? [...own, headBox(place.box, place.head.y, a)] : own };
        }),
      ),
    [scene, at],
  );
  const roads = useMemo(() => roadsOf(scene, at.boxes), [scene, at]);
  return (
    <svg className="lm-isl-sheet" style={ZERO} aria-hidden>
      {[...coast.depths].reverse().map((d, i) => (
        <path key={i} className="lm-isl-depth" data-nth={coast.depths.length - i} d={d} />
      ))}
      {coast.lands.map((l) => (
        <g key={l.id} data-hue="" className="lm-isl-land" style={hued(l.hue)}>
          <clipPath id={`lm-isl-${l.id}`}>
            <path d={l.d} />
          </clipPath>
          <path className="lm-isl-land__light" d={l.d} />
          <path className="lm-isl-land__ground" d={l.d} />
          <g clipPath={`url(#lm-isl-${l.id})`}>
            {[3, 2, 1].map((k) => (
              <path key={k} className="lm-isl-land__wash" data-nth={k} d={l.d} />
            ))}
          </g>
          <path className="lm-isl-land__coast" d={l.d} />
        </g>
      ))}
      {roads.map((r) => (
        <path key={r.id} data-hue="" className="lm-isl-road" data-wide={r.wide} style={hued(scene.things.get(r.from)!.hue)} d={r.d} />
      ))}
    </svg>
  );
});
/** The land under a name: all along the top, so that a land begins with one shore. */
const headBox = (land: Box, foot: number, a: Scene["areas"][number]): Box => {
  const { h } = nameBox(a, linesIn(a, land.w));
  return { x: land.x, y: foot - h, w: land.w, h };
};

/** A route from one card to another: it leaves from the sides that face each other and bends a little, as a course does. */
function routeOf(a: Box, b: Box): string {
  const [p, q] = [mid(a), mid(b)];
  const edge = (m: Box, to: { x: number; y: number }, from: { x: number; y: number }) => {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const k = Math.min(1, (m.w / 2 + 14) / Math.max(1, Math.abs(dx)), (m.h / 2 + 14) / Math.max(1, Math.abs(dy)));
    return { x: from.x + dx * k, y: from.y + dy * k };
  };
  const [s, e] = [edge(a, q, p), edge(b, p, q)];
  const [dx, dy] = [e.x - s.x, e.y - s.y];
  const bend = 0.12 * (dx >= 0 ? 1 : -1);
  return `M${s.x} ${s.y}Q${(s.x + e.x) / 2 + dy * bend} ${(s.y + e.y) / 2 - dx * bend} ${e.x} ${e.y}`;
}

const sign = (lit: Lit): string | null => (lit === "on" ? WORDS.on : lit === "by" ? WORDS.by : null);

export const islands: Look = {
  id: "islands",
  name: "Islands",
  face: "var(--lm-sans)",
  card: { width: { 0: CITY, 1: CARD, 2: CARD }, name: NAME, text: TEXT, pad: { x: 20, y: 18 }, gap: 6, foot: 0, alone: { 0: [84, 80, 74], 1: [40, 36, 32], 2: [34, 30, 28] } },
  head: { least: NAME_LEAST, most: NAME_MOST },
  headSize: (a) => {
    const size = nameBox(a, 2);
    return { w: size.w, h: size.h, dx: 0, dy: -size.h };
  },
  nameSize: (t) => {
    const w = Math.min(248, t.name.length * 7.4 + 22);
    return { w, h: 26, dx: -w / 2, dy: -13 };
  },
  arrange,
  steps: STEPS,
  bears: BEARS,
  Ground: ({ scene, at, quiet }) => (
    <div className="lm-isl-ground" data-quiet={quiet || undefined}>
      <Sheet scene={scene} at={at} />
    </div>
  ),
  Ties: ({ scene, at, of, lit }) => {
    const own = scene.ties.filter((t) => t.from === of || t.to === of);
    const ways = new Map(roadsOf(scene, at.boxes).map((r) => [r.id, r.d]));
    const clashes = scene.clashes.filter((c) => c.a === of || c.b === of);
    return (
      <svg className="lm-isl-ties" style={ZERO} aria-hidden>
        <defs>
          <marker id="lm-isl-rests" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
            <path d="M1 1L9 5L1 9" />
          </marker>
          <marker id="lm-isl-from" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4.5" markerHeight="4.5">
            <circle cx="5" cy="5" r="3.4" />
          </marker>
        </defs>
        {own.map((t) => {
          const [a, b] = [at.boxes.get(t.from), at.boxes.get(t.to)];
          if (!a || !b) return null;
          const d = (t.branch && ways.get(t.id)) || routeOf(a, b);
          return (
            <g key={t.id} data-lit={t.from === of ? "on" : "by"} data-hue="" style={hued(scene.things.get(t.from === of ? t.to : t.from)?.hue)}>
              <path className="lm-isl-tie__water" d={d} />
              <path className="lm-isl-tie" d={d} markerEnd={!t.branch && t.from === of ? "url(#lm-isl-rests)" : undefined} markerStart={!t.branch && t.from !== of ? "url(#lm-isl-from)" : undefined} />
            </g>
          );
        })}
        {clashes.map((c) => {
          const [a, b] = [at.boxes.get(c.a), at.boxes.get(c.b)];
          return a && b && lit.size ? <path key={c.id} className="lm-isl-tie" data-lit="clash" d={routeOf(a, b)} /> : null;
        })}
      </svg>
    );
  },
  Card: ({ thing, measured, says, distance, lit, picked, signs }) => {
    const own = NAME[thing.tier];
    const size = says !== "name" ? own.size : thing.tier === 0 && distance !== "far" ? Math.min(measured.alone.size, CITY_MID) : measured.alone.size;
    const all = says === "all";
    const state = signs.ghost ? WORDS.ghost[signs.ghost] : signs.clash ? WORDS.clash : signs.again ? WORDS.again : thing.kind === "idea" ? WORDS.idea : thing.state === "draft" ? WORDS.draft : signs.fresh ? WORDS.fresh : signs.asked ? WORDS.asked : null;
    const kind = signs.ghost ? "ghost" : signs.clash ? "clash" : signs.again ? "again" : thing.kind === "idea" ? "idea" : thing.state === "draft" ? "draft" : signs.fresh ? "fresh" : signs.asked ? "asked" : undefined;
    return (
      <div
        className="lm-isl-card"
        data-tier={thing.tier}
        data-says={says}
        data-sign={kind}
        data-ghost={signs.ghost ?? undefined}
        data-loose={thing.kind === "idea" || thing.state === "draft" || signs.ghost === "new" || undefined}
        data-idea={thing.kind === "idea" || undefined}
        data-lit={lit ?? undefined}
        data-picked={picked || undefined}
        style={type({ "--lm-fs-isl-name": size, "--lm-fs-isl-serif": size * SERIF, "--lm-fs-isl-text": TEXT.size, "--isl-lead": own.line })}
      >
        {says !== "nothing" && (
          <b className="lm-isl-card__name" dir="auto">
            {thing.name}
          </b>
        )}
        {all && thing.text && thing.text !== thing.name && (
          <span className="lm-isl-card__text" dir="auto">
            {thing.text}
          </span>
        )}
        {all && thing.tier === 0 && <span className="lm-isl-card__bears">{WORDS.bears(thing.weight)}</span>}
        {kind && (all || !(kind === "draft" || kind === "idea")) && <span className="lm-isl-card__sign">{all ? state : null}</span>}
        {all && sign(lit) && <span className="lm-isl-card__tied">{sign(lit)}</span>}
      </div>
    );
  },
  Head: ({ area, place, count, quiet }) => (
    <div className="lm-isl-head" data-quiet={quiet || undefined} style={type({ "--lm-fs-isl-land": nameSize(area), "--lm-fs-isl-serif": nameSize(area) * 1.1, "--lm-fs-isl-count": COUNT_SIZE })} dir="auto">
      {(linesIn(area, place.box.w) === 1 ? [area.name] : nameLines(area)).map((line, i, all) => (
        <span key={i}>
          {line}
          {i === all.length - 1 && <i>{count}</i>}
        </span>
      ))}
    </div>
  ),
  Heart: ({ scene, distance }) => (
    <div className="lm-isl-heart" data-distance={distance} style={type({ "--lm-fs-isl-title": titleSize(scene.name), "--lm-fs-isl-said": 28 })}>
      <Rose scene={scene} />
      <h2 dir="auto">{scene.name}</h2>
      {distance !== "far" && scene.sentence && <p dir="auto">{scene.sentence}</p>}
    </div>
  ),
  Name: ({ thing }) => (
    <span className="lm-isl-name" dir="auto" style={type({ "--lm-fs-isl-pill": 13 })}>
      {thing.name}
    </span>
  ),
};

/** The name fills the ring: as large as its longest line allows, on two lines or on three. */
const titleSize = (name: string): number => {
  const words = name.split(/\s+/);
  const line = Math.max(...words.map((w) => w.length), words.length > 1 ? name.length / 2 + 1.5 : 0, words.length > 4 ? 0 : 1);
  return Math.round(Math.max(72, Math.min(184, 1020 / (line * 0.52))));
};

/** The ring around the name, one tick for each decision: longer where more rests on it, broken where it is not settled. */
const Rose = memo(function Rose({ scene }: { scene: Scene }) {
  const all = scene.areas.flatMap((a) => a.things.map((id) => scene.things.get(id)!));
  const n = all.length + scene.areas.length * 2;
  const [rx, ry] = [HEART.w / 2 - 70, RING / 2 - 70];
  let k = 0;
  return (
    <svg className="lm-isl-rose" viewBox={`${-HEART.w / 2} ${-RING / 2} ${HEART.w} ${RING}`} aria-hidden>
      {scene.areas.map((a) => {
        k += 2;
        return (
          <g key={a.id} data-hue="" style={hued(a.hue)}>
            {a.things.map((id) => {
              const t = scene.things.get(id)!;
              const w = (2 * Math.PI * (k++ - 0.5)) / n - Math.PI / 2;
              const long = t.tier === 0 ? 58 : t.tier === 1 ? 30 : 18;
              const [c, s] = [Math.cos(w), Math.sin(w)];
              const [x, y] = [rx * c, ry * s];
              // straight out of the ring, not from its middle
              const l = Math.hypot(c / rx, s / ry);
              const [nx, ny] = [c / rx / l, s / ry / l];
              return <line key={id} data-tier={t.tier} data-loose={t.state === "draft" || undefined} x1={x} y1={y} x2={x + nx * long} y2={y + ny * long} />;
            })}
          </g>
        );
      })}
    </svg>
  );
});
