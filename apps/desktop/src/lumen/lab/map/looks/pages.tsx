// The look "Pages": a wall of pages, as a newspaper is made up. One grid of columns; each area a page with its name over it,
// what much stands on as a headline with a rule under it, and under the rule in columns what rests on it. From far away the
// words are hatching, as in an engraving, and they turn into letters where they stand when one comes nearer.

import type { CSSProperties, ReactNode } from "react";
import type { CardProps, GroundProps, HeadProps, HeartProps, Look, NameProps } from "../look";
import type { Letters } from "../measure";
import { ALONE_LINE } from "../measure";
import { standsAt } from "../../../canvas/Canvas";
import { arrange, CARD, COL, EDGE, HEADLINE, LEAF, STEPS } from "./pages/layout";
import { Stand } from "./pages/Stand";
import { Clashes, Ties } from "./pages/Ties";
import { SAYS } from "./pages/words";
import "./pages.css";

const letters = (size: number, line: number, weight: number): Letters => ({ size, line, weight });
/** A headline is measured higher than it is set: its text stands in two columns and needs a line more than one wide one. */
const SET = { 0: letters(38, 44, 600), 1: letters(20, 25, 600), 2: letters(17, 22, 600) } as const;
const TEXT = letters(15, 21, 400);
const PAD = { x: 10, y: 9 };

/** A size of its heading face; by dusk that face is smaller than the one names are measured in (pages.css). */
const heading = (size: number): CSSProperties => ({ fontSize: `calc(${size}px * var(--pg-grow))` });
const px = (v: Record<string, number>): CSSProperties => Object.fromEntries(Object.entries(v).map(([k, n]) => [`--pg-${k}`, `${n}px`]));

function Card({ thing, measured, says, distance, lit, picked, signs }: CardProps) {
  const { tier } = thing;
  const set = SET[tier];
  const idea = thing.kind === "idea";
  const draft = !idea && thing.state === "draft";
  const mark = signs.ghost ?? (signs.clash ? "clash" : signs.again ? "again" : idea ? "idea" : draft ? "draft" : null);
  const text = thing.text === thing.name ? "" : thing.text;
  let words: ReactNode;
  if (says === "nothing") words = <Hatch lines={measured.lines} rows={measured.textLines} tier={tier} seed={thing.name.length + text.length} />;
  else if (says === "name") {
    const free = Math.floor((measured.h - 2 * PAD.y - 8 - measured.alone.lines * measured.alone.size * ALONE_LINE) / TEXT.line);
    words = (
      <>
      <b className="lm-pg-name" dir="auto" style={{ ...heading(measured.alone.size), ...px({ line: measured.alone.size * ALONE_LINE }) }}>
        {thing.name}
      </b>
      {free > 1 && <span className="lm-pg-hatch" style={px({ high: free * TEXT.line })} />}
      </>
    );
  } else
    words = (
      <>
        <b className="lm-pg-name" dir="auto" style={{ ...heading(set.size), ...px({ line: set.line }) }}>
          {thing.name}
        </b>
        {text && (
          <span className="lm-pg-text" dir="auto" style={{ fontSize: TEXT.size }}>
            {text}
          </span>
        )}
      </>
    );
  return (
    <div className="lm-pg-card" data-tier={tier} data-says={says} data-far={distance} data-lit={lit ?? undefined} data-picked={picked || undefined} data-mark={mark ?? undefined} data-soft={draft || idea || undefined} data-fresh={signs.fresh || undefined}>
      <div className="lm-pg-ink">{words}</div>
      {mark && <i className="lm-pg-mark" style={{ fontSize: TEXT.size }}>{says === "all" ? SAYS[mark] : null}</i>}
      {signs.asked && <i className="lm-pg-asked" />}
    </div>
  );
}

/** Words too small to read, as an engraver draws shade: a line where each line of them stands. */
function Hatch({ lines, rows, tier, seed }: { lines: number; rows: number; tier: 0 | 1 | 2; seed: number }) {
  const { line } = SET[tier];
  const inner = [HEADLINE, CARD, LEAF][tier]! - 2 * PAD.x;
  const last = (n: number) => inner * (0.34 + ((seed * n) % 47) / 90);
  return (
    <>
      {lines > 1 && <span className="lm-pg-bars" style={px({ high: (lines - 1) * line, line })} />}
      <span className="lm-pg-bars" style={{ ...px({ high: line, line }), inlineSize: last(7) }} />
      {rows > 1 && <span className="lm-pg-hatch" style={px({ high: (rows - 1) * TEXT.line })} />}
      {rows > 0 && <span className="lm-pg-hatch" style={{ ...px({ high: TEXT.line }), inlineSize: last(13) }} />}
    </>
  );
}

function Ground({ scene, at, distance, quiet }: GroundProps) {
  return (
    <div className="lm-pg-ground" data-far={distance} data-quiet={quiet || undefined}>
      {scene.areas.map((a) => {
        const place = at.areas.get(a.id);
        return place && <div key={a.id} className="lm-pg-page" data-hue="" style={{ ...standsAt(place.box), "--lm-hue": a.hue } as CSSProperties} />;
      })}
      <Clashes scene={scene} at={at} distance={distance} />
      <Stand scene={scene} at={at} distance={distance} />
    </div>
  );
}

const NAME = 78;
const COUNT = 72;
function Head({ area, place, count, quiet }: HeadProps) {
  const w = place.box.w - 2 * EDGE;
  // a long name on a narrow page is set a little smaller, never cut
  const size = Math.min(NAME, (w - 130) / (area.name.length * 0.47));
  return (
    <div className="lm-pg-head" data-quiet={quiet || undefined} style={{ inlineSize: w, ...heading(size) }}>
      <span dir="auto">{area.name}</span>
      <em style={{ fontSize: COUNT }}>{count}</em>
    </div>
  );
}

/** The lines the sentence takes beside the name, and an em's share a letter takes in it. */
const DECK = { lines: 5, letter: 0.5 };
function Heart({ scene, box }: HeartProps) {
  const deck = box.h * 0.173;
  const wide = Math.max(3 * COL, (scene.sentence.length * DECK.letter * deck) / DECK.lines + 4 * deck);
  // it begins where a column of the pages does
  const right = Math.min(Math.ceil(wide / COL), Math.floor((box.w / COL) * 0.5)) * COL - EDGE - 2 * PAD.x;
  const size = Math.min(box.h * 0.74, (box.w - right - 140) / (scene.name.length * 0.48));
  return (
    <div className="lm-pg-mast" style={px({ right })}>
      <h1 dir="auto" style={heading(size)}>{scene.name}</h1>
      <p dir="auto" style={{ fontSize: deck }}>{scene.sentence}</p>
    </div>
  );
}

/** A far name is set in a narrow slip, so that it covers little and stays in the window at the wall's edge. */
const SLIP = { size: 13, line: 17, wide: 148, pad: 8 };
const slip = (name: string) => {
  const lines = Math.ceil((name.length * SLIP.size * 0.56) / (SLIP.wide - 2 * SLIP.pad));
  const w = lines > 1 ? SLIP.wide : name.length * SLIP.size * 0.56 + 2 * SLIP.pad;
  return { w, h: lines * SLIP.line + 6, dx: -w / 2, dy: -(lines * SLIP.line + 6) / 2 };
};
const Name = ({ thing }: NameProps) => (
  <span className="lm-pg-far" dir="auto" style={{ fontSize: SLIP.size, maxInlineSize: SLIP.wide }}>
    {thing.name}
  </span>
);

export const pages: Look = {
  id: "pages",
  name: "Pages",
  face: "var(--lm-sans)",
  card: {
    width: { 0: HEADLINE, 1: CARD, 2: LEAF },
    name: { 0: letters(38, 58, 600), 1: SET[1], 2: SET[2] },
    text: TEXT,
    pad: PAD,
    gap: 6,
    foot: 0,
    alone: { 0: [76, 70], 1: [34, 31, 28], 2: [30, 28] },
  },
  head: { least: 0.17, most: 2 },
  headSize: (a) => ({ w: a.name.length * 40 + 120, h: 120, dx: 0, dy: 0 }),
  nameSize: (t) => slip(t.name),
  arrange,
  steps: STEPS,
  Ground,
  Ties,
  Card,
  Head,
  Heart,
  Name,
};
