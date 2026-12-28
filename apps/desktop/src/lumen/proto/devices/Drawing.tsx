// The devices as drawn in code (ADR NEXT-sp), versions one and two: a computer on its stand, a laptop, a tablet, a phone.
// All four are drawn to one measure (model.ts SIZE), so they are as large beside each other as they are on a desk. What
// tells how one is, is the light in its screen: her flock turns in it while she is there, one bird waits at the door
// while it asks, nothing flies while it sleeps, and light rises in it while it is being set up. Every colour is the
// sheet's (devices.css).

import { memo, useId, useMemo } from "react";
import { type Device, type Form, SIZE } from "./model";

export type Look = "lit" | "dim" | "asking" | "needs" | "coming" | "outline";

export const lookOf = (d: Device): Look => (d.standing === "asking" ? "asking" : d.standing === "needs" ? "needs" : d.standing === "self" || d.standing === "here" ? "lit" : "dim");

/** A swallow in flight to the right, both wings up; about 24 long. */
const BIRD = "M10-1C7-2.6 5-2.6 3.6-2.4 4-6.4 3-10.6-.4-14.6-.2-9.6-1.4-5.4-3.4-2.2-7.4-5-12-6.4-17-6.4-12-3.4-8.4-.4-6 1.8-9 3-11.6 4.6-14 7-9.4 5.8-5 4.6-1 3.4 3.4 2.2 7.2.8 10-1Z";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
const SCREEN: Readonly<Record<Form, Box>> = {
  desk: { x: 11, y: 11, w: 518, h: 300, r: 6 },
  laptop: { x: 43, y: 10, w: 294, h: 188, r: 5 },
  tablet: { x: 11, y: 12, w: 168, h: 238, r: 7 },
  phone: { x: 5, y: 5, w: 74, h: 162, r: 10 },
};

export interface Bird {
  x: number;
  y: number;
  a: number;
  s: number;
}

/** The angle a sunflower turns by from seed to seed: spread so, no two birds are in each other's way. */
const TURN = Math.PI * (3 - Math.sqrt(5));

/** A flock that turns in a box: two broad arms of a spiral, the birds larger further out. The same each time. */
export function flock({ x, y, w, h }: Box, n: number): Bird[] {
  const [cx, cy] = [x + w * 0.52, y + h * 0.5];
  // any number between -0.5 and 0.5, the same for the same bird
  const some = (i: number, k: number) => ((Math.sin(i * k) * 43758.5453) % 1) / 2;
  const seeds = Math.round(n * 1.7);
  const size = Math.sqrt((w * h) / seeds) / 25;
  const birds: Bird[] = [];
  for (let i = 1; i <= seeds; i++) {
    const t = Math.sqrt(i / seeds);
    const a = i * TURN;
    // between the arms nobody flies
    if (Math.cos(2 * (a - t * 4.4)) < -0.18) continue;
    const r = t * 0.93;
    birds.push({
      x: cx + Math.cos(a) * r * w * 0.46,
      y: cy + Math.sin(a) * r * h * 0.45,
      a: (Math.atan2(Math.cos(a) * h, -Math.sin(a) * w) * 180) / Math.PI + 10 + some(i, 39.425) * 34,
      s: size * (0.42 + t * 0.62 + some(i, 12.9898) * 0.5),
    });
  }
  return birds;
}

const Flown = memo(function Flown({ birds, className }: { birds: readonly Bird[]; className: string }) {
  return (
    <g className={className}>
      {birds.map((b, i) => (
        <path key={i} d={BIRD} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.a.toFixed(1)}) scale(${b.s.toFixed(3)} ${(Math.cos((b.a * Math.PI) / 180) < 0 ? -b.s : b.s).toFixed(3)})`} style={{ animationDelay: `${i * 26}ms` }} />
      ))}
    </g>
  );
});

/** The same bird from the side, sitting; its feet are at 0 0. */
const SITS = "M-21 5C-15 1-10-3-7-8-4-15 2-19 8-18.4 9.4-22 14.4-22.6 16.2-19.4L20.6-18 16-16.4C15.8-9 9-2.6 1-1.6-5-.8-13 2.2-21 5Z";

/** The body of each form, without its screen. */
function Body({ form, metal }: { form: Form; metal: string }) {
  const s = SIZE[form];
  if (form === "desk")
    return (
      <>
        <path className="lm-ppd-foot" d="M236 320h68l9 88c1 7 6 11 14 12l38 4c5 1 5 6 0 6H175c-5 0-5-5 0-6l38-4c8-1 13-5 14-12Z" fill={metal} />
        <path className="lm-ppd-edge" d="M170 428.6h200" />
        <rect className="lm-ppd-side" x="4" y="4" width="536" height="318" rx="15" />
        <rect className="lm-ppd-body" x="0" y="0" width="536" height="322" rx="15" fill={metal} />
      </>
    );
  if (form === "laptop")
    return (
      <>
        <rect className="lm-ppd-body" x="34" y="0" width="312" height="212" rx="12" fill={metal} />
        <path className="lm-ppd-deck" d="M30 210h320l26 25c4 4 2 11-5 11H9c-7 0-9-7-5-11Z" fill={metal} />
        <path className="lm-ppd-keys" d="M50 216.5h280M44 221.5h292M37.5 227h305" />
        <path className="lm-ppd-edge" d="M4 239h372" />
      </>
    );
  return (
    <>
      <rect className="lm-ppd-side" x="3" y="1.5" width={s.w - 3} height={s.h - 1.5} rx={form === "phone" ? 15 : 17} />
      <rect className="lm-ppd-body" x="0" y="0" width={s.w - 3} height={s.h} rx={form === "phone" ? 15 : 17} fill={metal} />
    </>
  );
}

/** `far`: how much of it is set up, 0 to 1. `birds`: fewer where it is small. */
export const Drawing = memo(function Drawing({ form, look, far = 0, birds }: { form: Form; look: Look; far?: number; birds?: number }) {
  const id = useId();
  const { w, h } = SIZE[form];
  const inner = SCREEN[form];
  const n = birds ?? (form === "desk" ? 54 : form === "laptop" ? 46 : form === "tablet" ? 42 : 30);
  const flown = useMemo(() => (look === "lit" ? flock(inner, n) : look === "coming" ? flock(inner, n).filter((b) => (b.y - inner.y) / inner.h > 1 - far) : []), [look, inner, n, far]);
  const bezel = { x: inner.x, y: inner.y, width: form === "phone" || form === "tablet" ? inner.w - 3 : inner.w, height: inner.h, rx: inner.r };
  const [mx, my] = [inner.x + bezel.width / 2, inner.y + inner.h / 2];
  const plus = Math.min(inner.w, inner.h) * 0.15;
  return (
    <svg className="lm-ppd-dev" data-form={form} data-look={look} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0.35" y2="1">
          <stop className="lm-ppd-m1" offset="0" />
          <stop className="lm-ppd-m2" offset="0.5" />
          <stop className="lm-ppd-m3" offset="1" />
        </linearGradient>
        <radialGradient id={`${id}s`} cx="0.54" cy="0.5" r="0.72">
          <stop className="lm-ppd-s1" offset="0" />
          <stop className="lm-ppd-s2" offset="0.3" />
          <stop className="lm-ppd-s3" offset="0.68" />
          <stop className="lm-ppd-s4" offset="1" />
        </radialGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0.72" y2="1">
          <stop className="lm-ppd-g1" offset="0" />
          <stop className="lm-ppd-g2" offset="0.46" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect {...bezel} />
        </clipPath>
      </defs>
      {look === "outline" || look === "coming" ? null : <Body form={form} metal={`url(#${id}m)`} />}
      {look === "outline" || look === "coming" ? <Outline form={form} /> : null}
      <g clipPath={`url(#${id}c)`}>
        <rect className="lm-ppd-dark" {...bezel} />
        {look === "coming" ? (
          <>
            <rect className="lm-ppd-light" {...bezel} fill={`url(#${id}s)`} style={{ clipPath: `inset(${((1 - far) * 100).toFixed(1)}% 0 0 0)` }} />
            <path className="lm-ppd-rise" d={`M${inner.x} ${inner.y}h${bezel.width}`} style={{ transform: `translateY(${((1 - far) * inner.h).toFixed(1)}px)` }} />
          </>
        ) : look === "outline" ? null : (
          <rect className="lm-ppd-light" {...bezel} fill={`url(#${id}s)`} />
        )}
        {look === "lit" || look === "coming" ? <Stream box={inner} /> : null}
        <Flown birds={flown} className="lm-ppd-flock" />
        {look === "outline" ? null : <rect className="lm-ppd-glass" {...bezel} fill={`url(#${id}g)`} />}
      </g>
      {look === "asking" ? <path className="lm-ppd-waits" d={SITS} transform={`translate(${mx} ${inner.y + inner.h}) scale(${(Math.min(inner.w, inner.h) / 92).toFixed(2)})`} /> : null}
      {look === "needs" ? <path className="lm-ppd-broken" d={`M${mx - plus * 1.5} ${my}h${plus}M${mx + plus * 0.5} ${my}h${plus}`} /> : null}
      {look === "outline" ? <path className="lm-ppd-plus" d={`M${mx - plus} ${my}h${plus * 2}M${mx} ${my - plus}v${plus * 2}`} /> : null}
      {form === "phone" && look !== "outline" ? <rect className="lm-ppd-eye" x={w / 2 - 11.5} y="10" width="20" height="5.4" rx="2.7" /> : null}
    </svg>
  );
});

/** Long soft strokes that turn with the flock, as a brush would leave them. */
const Stream = memo(function Stream({ box: { x, y, w, h } }: { box: Box }) {
  const [cx, cy] = [x + w * 0.54, y + h * 0.5];
  const lines = Array.from({ length: 9 }, (_, i) => {
    const r = 0.16 + i * 0.1;
    const from = i * 2.2;
    const at = (a: number, k: number) => `${(cx + Math.cos(a) * r * k * w * 0.56).toFixed(1)} ${(cy + Math.sin(a) * r * k * h * 0.56).toFixed(1)}`;
    return `M${at(from, 0.9)}C${at(from + 0.75, 1.08)} ${at(from + 1.5, 1.16)} ${at(from + 2.3, 1.12)}`;
  });
  return <path className="lm-ppd-stream" d={lines.join("")} />;
});

function Outline({ form }: { form: Form }) {
  const s = SIZE[form];
  if (form === "desk")
    return (
      <g className="lm-ppd-out">
        <rect x="1" y="1" width="534" height="320" rx="15" />
        <path d="M236 321l-9 87c-1 7-6 11-14 12l-38 4c-5 1-5 5 0 5h190c5 0 5-4 0-5l-38-4c-8-1-13-5-14-12l-9-87" />
      </g>
    );
  if (form === "laptop")
    return (
      <g className="lm-ppd-out">
        <rect x="35" y="1" width="310" height="209" rx="12" />
        <path d="M30 210h320l26 25c4 4 2 10-5 10H9c-7 0-9-6-5-10Z" />
      </g>
    );
  return (
    <g className="lm-ppd-out">
      <rect x="1" y="1" width={s.w - 5} height={s.h - 2} rx={form === "phone" ? 15 : 17} />
    </g>
  );
}

/** The knocks of one that asks: three arcs at its shoulder, by the sheet's motion. */
export function Knocks() {
  return (
    <svg className="lm-ppd-knocks" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <path d="M12 40a18 18 0 0 1 18-18" />
      <path d="M5 38A26 26 0 0 1 28 13" />
      <path d="M-2 36A35 35 0 0 1 26 4" />
    </svg>
  );
}
