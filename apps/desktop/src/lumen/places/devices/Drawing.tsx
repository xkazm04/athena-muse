// The devices as they stand on the line (ADR 0197): a computer on its stand, a laptop, a tablet on its support, a phone
// in its cradle. Each is told from the others by its outline alone, so it is known at the size of a thumb. In a screen
// where she is there is what she is made of (motifs.ts), or she herself (portrait.ts); one piece of it waits at the door
// of a device that asks; nothing is in one she is not on; and light rises in one that is being set up. Every colour is
// the sheet's (devices.css).

import { memo, useId, useMemo, useRef } from "react";
import { DEFAULT_FORM } from "../../meeting/forms";
import films from "../../meeting/films.json";
import type { AthenaForm } from "../../meeting/types";
import { type Device, type Form, SIZE } from "./model";
import { COMING, type Portrait } from "./portrait";
import { type Box, LINE, motifOf, type Piece, some } from "../../her/motifs";

/** `stopped`: it was being set up, and that came to nothing. */
export type Look = "lit" | "dim" | "asking" | "needs" | "coming" | "outline" | "stopped";

export const lookOf = (d: Device): Look => (d.standing === "asking" ? "asking" : d.standing === "needs" ? "needs" : d.standing === "self" || d.standing === "here" ? "lit" : "dim");

const SCREEN: Readonly<Record<Form, Box>> = {
  desk: { x: 11, y: 11, w: 518, h: 298, r: 5 },
  laptop: { x: 45, y: 11, w: 290, h: 184, r: 4 },
  tablet: { x: 14, y: 16, w: 160, h: 226, r: 5 },
  phone: { x: 6, y: 5, w: 72, h: 152, r: 11 },
};

/** So many swallows fly in one that came forward; of another motif so many as it has for one of them. */
const FULL: Readonly<Record<Form, number>> = { desk: 230, laptop: 180, tablet: 150, phone: 96 };

/** Any word as a small number: each device has a picture of its own, and always the same. */
export const seedOf = (key: string): number => [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);

/** The pieces come in so many turns, one after the other, and each turn is one path: a path and a fade for every piece
 *  would be a surface of the graphics card for every piece. */
const TURNS = 6;
const TURN_MS = 116;

/** Which pieces come in together, by the name of their turn. The first `line` are there when it stands among the others,
 *  and the rest join them when it is near. `rose`: it is being set up, and they rise with its light, those of each step
 *  after the ones before. */
export function turnsOf<T extends Pick<Piece, "y">>(birds: readonly T[], line: number, { y, h }: Pick<Box, "y" | "h">, rose: readonly number[] = []): [string, T[]][] {
  const turns = new Map<string, T[]>();
  birds.forEach((b, i) => {
    const step = rose.findIndex((far) => far >= 1 || (b.y - y) / h > 1 - far);
    if (rose.length && step < 0) return;
    const turn = rose.length ? `rose.${rose[step]}` : `${i < line ? "line" : "near"}.${i % TURNS}`;
    turns.set(turn, [...(turns.get(turn) ?? []), b]);
  });
  return [...turns];
}

/** How far it has come so far, step by step; one that fell back begins there again. */
export const risen = (rose: readonly number[], far: number): readonly number[] => (rose.at(-1) === far ? rose : [...rose.filter((r) => r < far), far]);

const Pieces = memo(function Pieces({ turns, fill }: { turns: readonly [string, Piece[]][]; fill: string | undefined }) {
  return (
    <g className="lm-dl-flock lm-dl-stirs" style={fill ? { fill } : undefined}>
      {turns.map(([turn, pieces], i) => (
        <path key={turn} d={pieces.map((p) => p.d).join("")} style={{ animationDelay: `${(i % TURNS) * TURN_MS}ms` }} />
      ))}
    </g>
  );
});

/** What it is made of, without its screen. `m` is the metal, `s` its shaded side, `e` the light along its upper edge. */
function Body({ form, m, s, e }: { form: Form; m: string; s: string; e: string }) {
  const { w, h } = SIZE[form];
  if (form === "desk")
    return (
      <>
        <path className="lm-dl-back" d="M222 318h92l10 92H212Z" fill={s} />
        <path className="lm-dl-foot" d="M160 429c0-6 3-9 9-10l46-8h106l46 8c6 1 9 4 9 10Z" fill={m} />
        <path className="lm-dl-edge" d="M169 419l46-8h106l46 8" />
        <rect className="lm-dl-side" x="4" y="5" width="536" height="318" rx="14" fill={s} />
        <rect className="lm-dl-body" x="0" y="0" width="536" height="322" rx="14" fill={m} />
        <rect className="lm-dl-rim" x="1.5" y="1.5" width="533" height="319" rx="12.5" stroke={e} />
      </>
    );
  if (form === "laptop")
    return (
      <>
        <rect className="lm-dl-body" x="35" y="0" width="310" height="212" rx="12" fill={m} />
        <rect className="lm-dl-rim" x="36.5" y="1.5" width="307" height="209" rx="10.5" stroke={e} />
        <path className="lm-dl-deck" d="M35 208h310l31 27H4Z" fill={s} />
        <path className="lm-dl-keys" d="M54 213.5h272M48.5 218.4h283M43 223.6h294" />
        <path className="lm-dl-pad" d="M150 227.6h80l3 6h-86Z" />
        <path className="lm-dl-lip" d="M2 235h376c1 7-3 11-10 11H12c-7 0-11-4-10-11Z" fill={m} />
        <path className="lm-dl-edge" d="M4 235.4h372" />
      </>
    );
  if (form === "tablet")
    return (
      <>
        <path className="lm-dl-back" d="M120 180l58 82h-20l-50-70Z" fill={s} />
        <rect className="lm-dl-side" x="4" y="2" width={w - 5} height={h - 2} rx="16" fill={s} />
        <rect className="lm-dl-body" x="0" y="0" width={w - 2} height={h} rx="16" fill={m} />
        <rect className="lm-dl-rim" x="1.5" y="1.5" width={w - 5} height={h - 3} rx="14.5" stroke={e} />
      </>
    );
  return (
    <>
      <rect className="lm-dl-side" x="3" y="1.5" width={w - 3} height="160" rx="16" fill={s} />
      <rect className="lm-dl-body" x="0" y="0" width={w} height="162" rx="16" fill={m} />
      <rect className="lm-dl-rim" x="1" y="1" width={w - 2} height="160" rx="15" stroke={e} />
      <path className="lm-dl-lip" d={`M-9 ${h}c0-8 2-12 9-12h${w}c7 0 9 4 9 12Z`} fill={m} />
      <path className="lm-dl-edge" d={`M-4 ${h - 12}h${w + 8}`} />
    </>
  );
}

/** She as she stands in a screen, of its height, so far up; and where her face is in her picture, of its width: a phone shows
 *  no more than that. */
const TALL: Readonly<Record<Form, number>> = { desk: 1.3, laptop: 1.3, tablet: 1.04, phone: 0.92 };
const UP: Readonly<Record<Form, number>> = { desk: 0.1, laptop: 0.1, tablet: -0.02, phone: -0.06 };
const FACE: Partial<Record<string, number>> = { flock: 0.56, glass: 0.43, eclipse: 0.42, frost: 0.47, ink: 0.56 };

function Herself({ form, who, href, glass }: { form: Form; who: AthenaForm; href: string; glass: Box }) {
  const h = glass.h * TALL[form];
  const w = (h * films.width) / films.height;
  return <image className="lm-dl-herself lm-dl-stirs" href={href} x={glass.x + glass.w / 2 - w * (FACE[who] ?? 0.5)} y={glass.y - h * UP[form]} width={w} height={h} />;
}

/**
 * `who`: whose device it is. `portrait`: she herself is in it, in place of what she is made of; null where there
 * is no picture of her, and then it is what she is made of after all. `far`: how much of it is set up,
 * 0 to 1. `birds`: so many swallows, or as much of another motif, are in it on the line, fewer where it is small. `near`:
 * it came forward, and there is room for all of them. `seed`: whose picture it is (`seedOf`).
 */
export const Drawing = memo(function Drawing({ form, look, who = DEFAULT_FORM, portrait = null, far = 0, birds = 0, near = false, seed = 7 }: { form: Form; look: Look; who?: AthenaForm; portrait?: Portrait; far?: number; birds?: number; near?: boolean; seed?: number }) {
  const id = useId();
  const { w, h } = SIZE[form];
  const inner = SCREEN[form];
  const motif = motifOf(who);
  const line = Math.round(birds * motif.share);
  const n = near ? Math.round(FULL[form] * motif.share) : line;
  const lives = look === "lit" || look === "coming";
  const own = lives && portrait === null;
  const made = useMemo(() => (own ? motif.pieces(inner, n, seed) : []), [own, motif, inner, n, seed]);
  // once it is there its pieces stay as they rose
  const rose = useRef<readonly number[]>([]);
  if (look === "coming") rose.current = risen(rose.current, far);
  else if (rose.current.length) rose.current = look === "lit" ? risen(rose.current, 1) : [];
  const steps = rose.current;
  const turns = useMemo(() => turnsOf(made, line, inner, steps), [made, line, inner, steps]);
  const glass = { x: inner.x, y: inner.y, width: inner.w, height: inner.h, rx: inner.r };
  const [mx, my] = [inner.x + inner.w / 2, inner.y + inner.h / 2];
  const ly = inner.y + inner.h * LINE;
  const plus = Math.min(inner.w, inner.h) * 0.17;
  const open = look === "outline" || look === "coming" || look === "stopped";
  return (
    <svg className="lm-dl-dev" data-form={form} data-look={look} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0.42" y2="1">
          <stop className="lm-dl-m1" offset="0" />
          <stop className="lm-dl-m2" offset="0.42" />
          <stop className="lm-dl-m3" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop className="lm-dl-m2" offset="0" />
          <stop className="lm-dl-m3" offset="0.38" />
          <stop className="lm-dl-m2" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0.7" y2="1">
          <stop className="lm-dl-e1" offset="0" />
          <stop className="lm-dl-e2" offset="0.5" />
        </linearGradient>
        <linearGradient id={`${id}n`} x1="0" y1="0" x2="0" y2="1">
          <stop className="lm-dl-s4" offset="0" />
          <stop className="lm-dl-s3" offset="0.62" />
          <stop className="lm-dl-s4" offset="1" />
        </linearGradient>
        <radialGradient id={`${id}l`} cx="0.6" cy={LINE} r="0.62">
          <stop className="lm-dl-s1" offset="0" />
          <stop className="lm-dl-s2" offset="0.24" />
          <stop className="lm-dl-s0" offset="1" />
        </radialGradient>
        {motif.light ? (
          <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" {...(motif.light === "rises" ? { y1: inner.y, y2: ly } : { y1: ly, y2: inner.y })} x2="0">
            <stop className="lm-dl-f1" data-light={motif.light} offset="0.08" />
            <stop className="lm-dl-f2" offset="0.82" />
          </linearGradient>
        ) : null}
        {portrait === null ? null : (
          <radialGradient id={`${id}h`} cx="0.5" cy="0.42" r="0.72">
            <stop className="lm-dl-h1" offset="0.4" />
            <stop className="lm-dl-h2" offset="1" />
          </radialGradient>
        )}
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0.8" y2="1">
          <stop className="lm-dl-g1" offset="0" />
          <stop className="lm-dl-g2" offset="0.44" />
        </linearGradient>
        {/* square, though the glass is round: what fills the glass is round itself, and a round clip over it has the
            graphics card build its programs a second time at the first opening */}
        <clipPath id={`${id}c`}>
          <rect {...glass} rx={0} />
        </clipPath>
      </defs>
      {open ? <Outline form={form} /> : <Body form={form} m={`url(#${id}m)`} s={`url(#${id}s)`} e={`url(#${id}e)`} />}
      <g clipPath={`url(#${id}c)`}>
        <rect className="lm-dl-dark" {...glass} />
        {look === "outline" || look === "stopped" ? null : (
          <g className="lm-dl-world" style={look === "coming" ? { clipPath: `inset(${((1 - far) * 100).toFixed(1)}% 0 0 0)` } : undefined}>
            <rect className="lm-dl-light" {...glass} fill={`url(#${id}n)`} />
            <rect className="lm-dl-light" {...glass} fill={`url(#${id}l)`} />
            <path className="lm-dl-horizon" d={`M${inner.x} ${ly}h${inner.w}`} />
            {lives ? <path className="lm-dl-water" d={water(inner)} /> : null}
            {own && motif.body ? <path className="lm-dl-disc" d={motif.body(inner)} /> : null}
            {lives && portrait && portrait !== COMING ? (
              <>
                <rect className="lm-dl-ground" {...glass} />
                <Herself form={form} who={who} href={portrait} glass={inner} />
                <rect className="lm-dl-around" {...glass} fill={`url(#${id}h)`} />
              </>
            ) : null}
          </g>
        )}
        {look === "coming" ? <path className="lm-dl-rise" d={`M${inner.x} ${inner.y}h${inner.w}`} style={{ transform: `translateY(${((1 - far) * inner.h).toFixed(1)}px)` }} /> : null}
        {own ? <Pieces turns={turns} fill={motif.light ? `url(#${id}f)` : undefined} /> : null}
        {/* nothing flies in front of her face */}
        {look === "lit" && own ? (
          <g className="lm-dl-passes" style={{ transform: `translate(${inner.x}px, ${(inner.y + inner.h * 0.5).toFixed(0)}px)` }}>
            <path d={motif.flies} transform={`scale(${(Math.min(inner.w, inner.h) / 150).toFixed(2)})`} />
          </g>
        ) : null}
        {open && look !== "coming" ? null : <rect className="lm-dl-glass" {...glass} fill={`url(#${id}g)`} />}
      </g>
      {open ? null : <rect className="lm-dl-seam" {...glass} />}
      {look === "asking" ? <path className="lm-dl-waits" d={motif.waits} transform={`translate(${mx} ${ly}) scale(${(Math.min(inner.w, inner.h) / 86).toFixed(2)})`} /> : null}
      {look === "needs" || look === "stopped" ? <path className="lm-dl-broken" d={`M${mx - plus * 1.5} ${my}h${plus}M${mx + plus * 0.5} ${my}h${plus}`} /> : null}
      {look === "outline" ? <path className="lm-dl-plus" d={`M${mx - plus} ${my}h${plus * 2}M${mx} ${my - plus}v${plus * 2}`} /> : null}
      {form === "phone" && !open ? <rect className="lm-dl-eye" x={w / 2 - 10} y="10" width="20" height="5.6" rx="2.8" /> : null}
      {form === "tablet" && !open ? <circle className="lm-dl-eye" cx={w / 2 - 1} cy="8.4" r="2.2" /> : null}
    </svg>
  );
});

/** The light on the water under the line: short strokes, shorter the nearer they come. */
const water = ({ x, y, w, h }: Box): string =>
  Array.from({ length: 5 }, (_, i) => {
    const wide = w * (0.34 - i * 0.055);
    return `M${(x + w * 0.6 - wide / 2 + (some(i, 2) - 0.5) * w * 0.05).toFixed(1)} ${(y + h * (LINE + 0.035 + i * 0.033)).toFixed(1)}h${wide.toFixed(1)}`;
  }).join("");

function Outline({ form }: { form: Form }) {
  const { w, h } = SIZE[form];
  return (
    <g className="lm-dl-out">
      {form === "desk" ? (
        <>
          <rect x="1" y="1" width="534" height="320" rx="14" />
          <path d="M222 321l-9 90-46 8c-5 1-7 4-7 10h216c0-6-2-9-7-10l-46-8-9-90" />
        </>
      ) : form === "laptop" ? (
        <>
          <rect x="36" y="1" width="308" height="207" rx="12" />
          <path d="M35 208h310l33 27c0 7-3 10-10 10H12c-7 0-10-3-10-10Z" />
        </>
      ) : form === "tablet" ? (
        <rect x="1" y="1" width={w - 4} height={h - 2} rx="16" />
      ) : (
        <rect x="1" y="1" width={w - 2} height={h - 2} rx="16" />
      )}
    </g>
  );
}

/** The knocks of one that asks: three arcs at its shoulder, by the sheet's motion. */
export function Knocks() {
  return (
    <svg className="lm-dl-knocks" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <path d="M12 40a18 18 0 0 1 18-18" />
      <path d="M5 38A26 26 0 0 1 28 13" />
      <path d="M-2 36A35 35 0 0 1 26 4" />
    </svg>
  );
}
