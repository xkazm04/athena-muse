// The doors of the rooms of Settings: in each an engraving of what it is about, out of lines that rise and fall as the
// lines of Home do. Arithmetic only: a height for every place, and the lines over it, the far ones first so that the
// near ones cover them.

import type { Group } from "./model";

/** The door's own measure; it stands on its lower edge. */
export const DOOR = { w: 120, h: 176 };
const LINES = 27;
const STEP = 2;
/** The first line lies so far under the top of the arch, and a height of 1 lifts a line by so much. */
const HEAD = 16;
const LIFT = 30;

const bump = (x: number, y: number, r: number) => Math.exp(-(x * x + y * y) / (r * r));
const inside = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** The height at a place: `x` from -1 to 1 across, `y` from -1 (far) to 1 (near). */
const LAND: Record<Group, (x: number, y: number) => number> = {
  // a thought: one point, and the rings it makes
  mind: (x, y) => {
    const r = Math.hypot(x, y * 1.25);
    return 1.15 * bump(x, y * 1.25, 0.2) + 0.3 * Math.cos(r * 17) * Math.exp(-r * 1.7);
  },
  // a voice
  manner: (x, y) => 0.95 * Math.sin(x * 15) * Math.exp(-x * x * 3.4) * bump(0, y - 0.05, 0.34),
  // hills, and a way between them
  reach: (x, y) => {
    const way = Math.exp(-(((x - 0.3 * Math.sin(y * 3.2)) / (0.1 + 0.12 * (y + 1))) ** 2));
    return (0.95 * bump(x + 0.62, y + 0.25, 0.42) + 1.05 * bump(x - 0.66, y + 0.4, 0.46) + 0.5 * bump(x + 0.45, y - 0.6, 0.4) + 0.45 * bump(x - 0.6, y - 0.5, 0.36)) * (1 - 0.9 * way);
  },
  // the moon over a still night
  work: (x, y) => {
    const r2 = ((x - 0.12) ** 2 + ((y + 0.36) * 1.32) ** 2) / 0.2;
    return r2 < 1 ? 1.05 * Math.sqrt(1 - r2) : 0.05 * Math.sin(x * 9 + y * 14) * inside(y, 0.2, 0.7);
  },
  // the sun, and the light around it
  look: (x, y) => {
    const r = Math.hypot(x, (y - 0.06) * 1.35);
    return r < 0.4 ? 1.05 * Math.sqrt(1 - (r / 0.4) ** 2) + 0.12 : 0.17 * Math.cos((r - 0.4) * 21) * Math.exp(-(r - 0.4) * 1.9);
  },
  // what is laid on what was there before
  keeps: (x, y) => {
    const d = Math.max(Math.abs(x) * 1.1, Math.abs(y + 0.02) * 1.15);
    return [0.86, 0.62, 0.38, 0.16].reduce((sum, edge) => sum + 0.32 * inside(-d, -edge, -edge + 0.05), 0);
  },
};

/** The paths of a door's picture, from the far one to the near one; each is closed below, so it covers what it hides. */
export function linesOf(group: Group): string[] {
  const land = LAND[group];
  return Array.from({ length: LINES }, (_, i) => {
    const y = HEAD + ((DOOR.h - HEAD) * i) / LINES;
    const points: string[] = [];
    for (let px = 0; px <= DOOR.w; px += STEP) points.push(`${px} ${(y - LIFT * land((px / DOOR.w) * 2 - 1, (i / (LINES - 1)) * 2 - 1)).toFixed(1)}`);
    return `M${points.join("L")}`;
  });
}

/** The arch of a door. */
export const ARCH = `M0.75 ${DOOR.h}V${DOOR.w / 2}A${DOOR.w / 2 - 0.75} ${DOOR.w / 2 - 0.75} 0 0 1 ${DOOR.w - 0.75} ${DOOR.w / 2}V${DOOR.h}`;
