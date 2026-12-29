// The devices as they stand on the line (ADR NEXT-sp): a computer on its stand, a laptop, a tablet on its support, a phone
// in its cradle. Each is told from the others by its outline alone, so it is known at the size of a thumb. They are made
// of what she is made of: in a screen where she is, the swallows of her hair fly over her line; one bird waits at the
// door of a device that asks; nothing flies in one she is not on; and light rises in one that is being set up. Every
// colour is the sheet's (devices.css).

import { memo, useId, useMemo } from "react";
import { type Device, type Form, SIZE } from "./model";

/** `stopped`: it was being set up, and that came to nothing. */
export type Look = "lit" | "dim" | "asking" | "needs" | "coming" | "outline" | "stopped";

export const lookOf = (d: Device): Look => (d.standing === "asking" ? "asking" : d.standing === "needs" ? "needs" : d.standing === "self" || d.standing === "here" ? "lit" : "dim");

/** A swallow in flight to the right, both wings up; about 24 long. */
const BIRD = "M10-1C7-2.6 5-2.6 3.6-2.4 4-6.4 3-10.6-.4-14.6-.2-9.6-1.4-5.4-3.4-2.2-7.4-5-12-6.4-17-6.4-12-3.4-8.4-.4-6 1.8-9 3-11.6 4.6-14 7-9.4 5.8-5 4.6-1 3.4 3.4 2.2 7.2.8 10-1Z";
/** The same bird from the side, sitting; its feet are at 0 0. */
const SITS = "M-21 5C-15 1-10-3-7-8-4-15 2-19 8-18.4 9.4-22 14.4-22.6 16.2-19.4L20.6-18 16-16.4C15.8-9 9-2.6 1-1.6-5-.8-13 2.2-21 5Z";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
const SCREEN: Readonly<Record<Form, Box>> = {
  desk: { x: 11, y: 11, w: 518, h: 298, r: 5 },
  laptop: { x: 45, y: 11, w: 290, h: 184, r: 4 },
  tablet: { x: 14, y: 16, w: 160, h: 226, r: 5 },
  phone: { x: 6, y: 5, w: 72, h: 152, r: 11 },
};

/** Her line in a screen: so far down. */
const LINE = 0.8;

export interface Bird {
  x: number;
  y: number;
  a: number;
  s: number;
}

/** The currents her hair flies in, in shares of the screen: from, two points that pull, to. */
const CURRENTS: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
  [-0.06, 0.62, 0.3, 0.86, 0.44, 0.24, 1.06, 0.14],
  [-0.06, 0.36, 0.26, 0.6, 0.5, 0.1, 1.06, -0.04],
  [-0.02, 0.8, 0.4, 0.82, 0.6, 0.52, 1.06, 0.4],
];

/** A number from 0 to 1, the same for the same two. */
const some = (i: number, k: number) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Any word as a small number: each device has a flight of its own, and always the same. */
export const seedOf = (key: string): number => [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);

/** `n` swallows over the line of a screen, most of them small and close to their current, one in nine large and near. */
export function flight({ x, y, w, h }: Box, n: number, seed: number): Bird[] {
  // many are a current, few are birds
  const size = (Math.sqrt((w * h) / n) / 25) * Math.min(1, 8 / Math.sqrt(n));
  const lift = (some(seed, 1) - 0.5) * 0.12;
  return Array.from({ length: n }, (_, i) => {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = CURRENTS[i % 3]!;
    const u = (Math.floor(i / 3) + some(i, seed)) / Math.ceil(n / 3);
    const v = 1 - u;
    const at = (a: number, b: number, c: number, d: number) => v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
    const to = (a: number, b: number, c: number, d: number) => v * v * (b - a) + 2 * v * u * (c - b) + u * u * (d - c);
    const near = i % 9 === 4;
    const off = (some(i, seed + 3) + some(i, seed + 4) - 1) * (near ? 0.24 : 0.075);
    return {
      x: x + at(x0, x1, x2, x3) * w,
      y: Math.min(y + (LINE - 0.04) * h, y + (at(y0, y1, y2, y3) + off + lift) * h),
      a: (Math.atan2(to(y0, y1, y2, y3) * h, to(x0, x1, x2, x3) * w) * 180) / Math.PI + (some(i, seed + 5) - 0.5) * 26,
      s: size * (near ? 1.2 + some(i, 9) * 0.9 : 0.34 + some(i, 8) * 0.42),
    };
  });
}

const Flown = memo(function Flown({ birds }: { birds: readonly Bird[] }) {
  return (
    <g className="lm-dl-flock">
      {birds.map((b, i) => (
        <path key={i} d={BIRD} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.a.toFixed(1)}) scale(${b.s.toFixed(3)})`} style={{ animationDelay: `${(i % 30) * 24}ms` }} />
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

/**
 * `far`: how much of it is set up, 0 to 1. `birds`: so many fly in it, fewer where it is small. `seed`: whose flight it
 * is (`seedOf`).
 */
export const Drawing = memo(function Drawing({ form, look, far = 0, birds, seed = 7 }: { form: Form; look: Look; far?: number; birds?: number; seed?: number }) {
  const id = useId();
  const { w, h } = SIZE[form];
  const inner = SCREEN[form];
  const n = birds ?? (form === "desk" ? 230 : form === "laptop" ? 180 : form === "tablet" ? 150 : 96);
  const lives = look === "lit" || look === "coming";
  const flown = useMemo(() => (lives ? flight(inner, n, seed) : []), [lives, inner, n, seed]);
  const rises = look === "coming" ? flown.filter((b) => (b.y - inner.y) / inner.h > 1 - far) : flown;
  const glass = { x: inner.x, y: inner.y, width: inner.w, height: inner.h, rx: inner.r };
  const [mx, my] = [inner.x + inner.w / 2, inner.y + inner.h / 2];
  const line = inner.y + inner.h * LINE;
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
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0.8" y2="1">
          <stop className="lm-dl-g1" offset="0" />
          <stop className="lm-dl-g2" offset="0.44" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect {...glass} />
        </clipPath>
      </defs>
      {open ? <Outline form={form} /> : <Body form={form} m={`url(#${id}m)`} s={`url(#${id}s)`} e={`url(#${id}e)`} />}
      <g clipPath={`url(#${id}c)`}>
        <rect className="lm-dl-dark" {...glass} />
        {look === "outline" || look === "stopped" ? null : (
          <g className="lm-dl-world" style={look === "coming" ? { clipPath: `inset(${((1 - far) * 100).toFixed(1)}% 0 0 0)` } : undefined}>
            <rect className="lm-dl-light" {...glass} fill={`url(#${id}n)`} />
            <rect className="lm-dl-light" {...glass} fill={`url(#${id}l)`} />
            <path className="lm-dl-horizon" d={`M${inner.x} ${line}h${inner.w}`} />
            {lives ? <path className="lm-dl-water" d={water(inner)} /> : null}
          </g>
        )}
        {look === "coming" ? <path className="lm-dl-rise" d={`M${inner.x} ${inner.y}h${inner.w}`} style={{ transform: `translateY(${((1 - far) * inner.h).toFixed(1)}px)` }} /> : null}
        <Flown birds={rises} />
        {look === "lit" ? (
          <g className="lm-dl-passes" style={{ transform: `translate(${inner.x}px, ${(inner.y + inner.h * 0.5).toFixed(0)}px)` }}>
            <path d={BIRD} transform={`scale(${(Math.min(inner.w, inner.h) / 150).toFixed(2)})`} />
          </g>
        ) : null}
        {open && look !== "coming" ? null : <rect className="lm-dl-glass" {...glass} fill={`url(#${id}g)`} />}
      </g>
      {open ? null : <rect className="lm-dl-seam" {...glass} />}
      {look === "asking" ? <path className="lm-dl-waits" d={SITS} transform={`translate(${mx} ${line}) scale(${(Math.min(inner.w, inner.h) / 86).toFixed(2)})`} /> : null}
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
