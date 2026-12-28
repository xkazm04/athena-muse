// The way from one place to another: out, over and in again, so that one sees where one goes. The shortest such way for
// the eye, after J. J. van Wijk and W. A. A. Nuij, "Smooth and efficient zooming and panning" (2003). Pure.

import { clampZ } from "./camera";
import type { Camera, View } from "./types";

const RHO = 1.42;
/** Ms for one unit of the way, and the least and the most a flight takes. */
const PACE = 360;
const SHORTEST = 220;
const LONGEST = 900;

export interface Flight {
  ms: number;
  /** Where one is at `t`, 0 to 1. */
  at: (t: number) => Camera;
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function flight(from: Camera, to: Camera, view: View): Flight {
  const wide = Math.max(1, view.size.w);
  const [w0, w1] = [wide / from.z, wide / to.z];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(dx, dy);
  let length: number;
  let on: (s: number) => { u: number; w: number };
  if (far < w0 * 1e-4) {
    length = Math.abs(Math.log(w1 / w0)) / RHO;
    const way = w1 < w0 ? -1 : 1;
    on = (s) => ({ u: length ? s / length : 1, w: w0 * Math.exp(way * RHO * s) });
  } else {
    const r2 = RHO * RHO;
    const b = (w: number, sign: 1 | -1) => (w1 * w1 - w0 * w0 + sign * r2 * r2 * far * far) / (2 * w * r2 * far);
    const r = (x: number) => Math.log(Math.sqrt(x * x + 1) - x);
    const [r0, r1] = [r(b(w0, 1)), r(b(w1, -1))];
    length = (r1 - r0) / RHO;
    on = (s) => ({ u: (w0 / (r2 * far)) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0)), w: (w0 * Math.cosh(r0)) / Math.cosh(RHO * s + r0) });
  }
  return {
    ms: length < 1e-3 ? 0 : Math.min(LONGEST, Math.max(SHORTEST, length * PACE)),
    at: (t) => {
      if (t >= 1) return to;
      const { u, w } = on(ease(Math.max(0, t)) * length);
      // over a very wide ground the shortest way would go out until nothing can be seen of it
      return { x: from.x + u * dx, y: from.y + u * dy, z: clampZ(wide / w) };
    },
  };
}
