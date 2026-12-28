// Branches: the mind map, grown up. In the middle a ring with one tick for each decision; from the ticks of an area hairs
// run together into its trunk, the trunk swings out and lies level as a bough, and the decisions hang from it in
// columns. The name of the area stands on its bough. The lines carry the colour; the cards stay calm.

import { memo, useMemo, type CSSProperties } from "react";
import { t } from "../../../locale/t";
import type { CardProps, GroundProps, HeadProps, HeartProps, Look, NameProps, TiesProps } from "../look";
import { mid } from "../../../canvas/camera";
import { cord, drawn } from "./branches/draw";
import { HEAD, RING, STEPS, arrange, headLines, headRoom } from "./branches/grow";
import "./branches.css";

const letters = (size: number, line: number, weight: number) => ({ size, line, weight });
const CARD: Look["card"] = {
  width: { 0: 656, 1: 296, 2: 296 },
  name: { 0: letters(52, 57, 600), 1: letters(20, 25, 600), 2: letters(19, 24, 560) },
  text: letters(15, 21.5, 400),
  pad: { x: 21, y: 18 },
  gap: 7,
  foot: 0,
  alone: { 0: [84, 78], 1: [38, 34, 30, 27], 2: [38, 34, 30, 27] },
};
const HEAD_SIZE = 72;
/** Type on the ground is in px of the world, which the cards are measured with (measure.ts), and not on the app's scale. */
const type = (weight: string | number, size: number, line: number, face: "heading" | "sans" = "sans"): CSSProperties =>
  ({ font: `${weight} ${face === "heading" ? `calc(${size}px * var(--br-serif))` : `${size}px`} / ${line}px var(--lm-${face})` });
const HEADING = "calc(var(--lm-heading-weight) + 100)";

// TODO(catalog): the words that have no line in the catalog yet; a look does not write in it
const WORDS = { again: "Look again", clash: "Does not fit", asked: "Her question", fresh: "New here", new: "She adds this", changed: "She rewords this", out: "She takes this out" };

/** One word at a time on a card: what the person has to do something about comes first. */
function signOf({ thing, signs }: Pick<CardProps, "thing" | "signs">): { is: string; word: string } | null {
  if (signs.clash) return { is: "clash", word: WORDS.clash };
  if (signs.ghost) return { is: `ghost-${signs.ghost}`, word: WORDS[signs.ghost] };
  if (signs.again) return { is: "again", word: WORDS.again };
  if (signs.asked) return { is: "asked", word: WORDS.asked };
  if (signs.fresh) return { is: "fresh", word: WORDS.fresh };
  if (thing.kind === "idea") return { is: "idea", word: t("lab.line.idea.short") };
  if (thing.state === "draft") return { is: "draft", word: t("lab.draft") };
  return null;
}

const Card = ({ thing, measured, says, distance, lit, picked, signs }: CardProps) => {
  const sign = signOf({ thing, signs });
  const name = CARD.name[thing.tier];
  const set = says === "name" ? { size: measured.alone.size, line: measured.alone.size * 1.16 } : name;
  return (
    <div
      className="lm-br-card"
      data-tier={thing.tier}
      data-kind={thing.kind}
      data-state={thing.state}
      data-sign={sign?.is}
      data-lit={lit ?? undefined}
      data-picked={picked || undefined}
      data-says={says}
      data-distance={distance}
    >
      {says !== "nothing" && (
        <span className="lm-br-name" dir="auto" style={type(name.weight, set.size, set.line, "heading")}>
          {thing.name}
        </span>
      )}
      {says === "all" && thing.text && thing.text !== thing.name && (
        <span className="lm-br-text" dir="auto" style={type(CARD.text.weight, CARD.text.size, CARD.text.line)}>
          {thing.text}
        </span>
      )}
      {says === "all" && thing.tier === 0 && thing.weight > 0 && measured.h - 2 * CARD.pad.y - measured.lines * name.line - CARD.gap - measured.textLines * CARD.text.line > 38 && (
        <span className="lm-br-foot" aria-hidden style={type(500, CARD.text.size, CARD.text.size)}>
          <svg width={Math.min(thing.weight, 40) * 8} height="14">
            <path d={Array.from({ length: Math.min(thing.weight, 40) }, (_, i) => `M${i * 8 + 1} 0V14`).join("")} />
          </svg>
          {t("lab.ties.by", { n: thing.weight, names: String(thing.weight) })}
        </span>
      )}
      {says === "nothing" && distance === "far" && <span className="lm-br-words" style={{ inlineSize: `${Math.min(80, 30 + thing.name.length * 1.3)}%` }} />}
      {sign && <span className="lm-br-sign" style={type(560, CARD.text.size, 22)}>{says === "all" && sign.word}</span>}
    </div>
  );
};

const SVG: CSSProperties = { position: "absolute", overflow: "visible", width: 1, height: 1, left: 0, top: 0 };

const THICK = { far: 1, mid: 0.74, near: 0.5 } as const;
const Ground = memo(({ scene, at, quiet, distance }: GroundProps) => {
  const lines = useMemo(() => drawn(scene, at, THICK[distance]), [scene, at, distance]);
  const hue = useMemo(() => new Map(scene.areas.map((a) => [a.id, a.hue])), [scene]);
  const c = mid(at.heart);
  return (
    <svg className="lm-br-ground" data-quiet={quiet || undefined} data-distance={distance} style={SVG} aria-hidden>
      <defs>
        <pattern id="lm-br-hatch" width="40" height="17" patternUnits="userSpaceOnUse">
          <path d="M0 8.5H40" className="lm-br-hatch" />
        </pattern>
        <radialGradient id="lm-br-fade">
          <stop offset="0" stopColor="white" stopOpacity="0.9" />
          <stop offset="0.62" stopColor="white" stopOpacity="0.62" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="lm-br-round">
          <ellipse rx={RING.x * 1.75} ry={RING.y * 1.75} fill="url(#lm-br-fade)" />
        </mask>
      </defs>
      <g transform={`translate(${c.x} ${c.y})`}>
      <rect x={-RING.x * 1.75} y={-RING.y * 1.75} width={RING.x * 3.5} height={RING.y * 3.5} fill="url(#lm-br-hatch)" mask="url(#lm-br-round)" />
      <ellipse rx={RING.x} ry={RING.y} className="lm-br-ring" />
      {lines.map((l) => (
        <g key={l.area} data-hue="" style={{ "--lm-hue": hue.get(l.area) } as CSSProperties}>
          <path d={l.hairs} className="lm-br-hair" />
          <path d={l.thin} className="lm-br-hair" data-loose="" />
          <path d={l.solid} className="lm-br-limb" />
          {distance === "far" ? <path d={l.light} className="lm-br-light" /> : <path d={l.grain} className="lm-br-grain" />}
          <path d={l.loose} className="lm-br-loose" />
          <path d={l.arc} className="lm-br-arc" />
          <path d={l.ticks} className="lm-br-tick" />
          <path d={l.heavy} className="lm-br-tick" data-heavy="" />
        </g>
      ))}
      </g>
    </svg>
  );
});
Ground.displayName = "Ground";

const Ties = ({ scene, at, of, distance }: TiesProps) => {
  const own = scene.ties.filter((x) => x.from === of || x.to === of);
  const clashes = scene.clashes.filter((c) => c.a === of || c.b === of);
  const dot = distance === "far" ? 26 : 11;
  return (
    <svg className="lm-br-ties" style={SVG} data-distance={distance} aria-hidden>
      {own.map((x) => {
        const [a, b] = [at.boxes.get(x.from), at.boxes.get(x.to)];
        if (!a || !b) return null;
        const c = cord(x.id, a, b);
        const hue = scene.things.get(x.from === of ? x.to : x.from)!.hue;
        return (
          <g key={x.id} data-way={x.from === of ? "on" : "by"} {...(hue === null ? {} : { "data-hue": "", style: { "--lm-hue": hue } as CSSProperties })}>
            <path d={c.d} />
            <circle cx={c.end.x} cy={c.end.y} r={x.from === of ? dot : dot * 0.6} />
          </g>
        );
      })}
      {clashes.map((x) => {
        const [a, b] = [at.boxes.get(x.a), at.boxes.get(x.b)];
        return a && b ? (
          <g key={x.id} data-way="clash">
            <path d={cord(x.id, a, b).d} />
          </g>
        ) : null;
      })}
    </svg>
  );
};

const Head = ({ area, place, count, quiet }: HeadProps) => {
  const lines = headLines(area.name);
  return (
    <div className="lm-br-head" data-side={place.side} data-quiet={quiet || undefined} style={{ ...type(HEADING, HEAD_SIZE, HEAD_SIZE * 1.04, "heading"), textAlign: place.side < 0 ? "right" : "left" }}>
      {lines.map((l, i) => (
        <div key={l} dir="auto">
          {l}
          {i === lines.length - 1 && <span className="lm-br-count" style={type(400, HEAD_SIZE * 0.55, HEAD_SIZE * 0.55)}>{count}</span>}
        </div>
      ))}
    </div>
  );
};

/** As large as its longest word and its length let it be inside the ring. */
const titleSize = (name: string) => Math.min(190, 860 / (0.56 * Math.max(...name.split(/\s+/).map((w) => w.length))), Math.sqrt((820 * 560) / (0.66 * name.length)));

const Heart = ({ scene, distance }: HeartProps) => (
  <div className="lm-br-heart" data-distance={distance}>
    <svg style={{ ...SVG, left: RING.x, top: RING.y }} aria-hidden>
      <ellipse rx={RING.x - 3} ry={RING.y - 3} className="lm-br-inside" />
      <ellipse rx={RING.x - 3} ry={RING.y - 3} fill="url(#lm-br-hatch)" opacity={0.75} />
    </svg>
    <span className="lm-br-title" dir="auto" style={type(HEADING, titleSize(scene.name), titleSize(scene.name) * 1.02, "heading")}>
      {scene.name}
    </span>
    {distance !== "far" && (
      <span className="lm-br-sentence" dir="auto" style={type(400, 27, 38)}>
        {scene.sentence}
      </span>
    )}
  </div>
);

/** A far name stands on two lines when it is long, so that it covers less beside it. */
const farName = (name: string) => {
  const w = name.length * 7.1;
  return w <= 146 ? { w: w + 24, h: 26 } : { w: 168, h: w <= 250 ? 42 : 59 };
};
const Name = ({ thing }: NameProps) => (
  <span className="lm-br-far" dir="auto" style={type(520, 13, 17)}>
    {thing.name}
  </span>
);

export const branches: Look = {
  id: "branches",
  name: "Branches",
  face: "var(--lm-sans)",
  card: CARD,
  arrange: (scene, sizes) => arrange(scene, sizes),
  steps: STEPS,
  round: true,
  Ground,
  Ties,
  Card,
  Head,
  Heart,
  Name,
  head: { least: 0.34, most: 1 },
  headSize: (a) => {
    const { w, h } = headRoom(a);
    const k = HEAD_SIZE / HEAD.line;
    return { w: w * k, h: h * k, dx: 0, dy: -h * k };
  },
  nameSize: (x) => {
    const { w, h } = farName(x.name);
    return { w, h, dx: -w / 2, dy: -h / 2 };
  },
};
