// @vitest-environment node
// The rule that puts a packaged Athena on the stage, held against the fourteen, whose places were found by eye: how far
// from them would it have put them? Their chins stand in scripts/athenas/films.mjs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { BuiltInForm } from "../../lib/contract";
import { ALL_FORMS } from "../meeting/forms";
import { asleep, PLACE_OF } from "../meeting/stage/places";
import type { Point } from "../meeting/types";
import { type Face, frameOf, frameOfFace, measureOf, placeOf, placeOfFace } from "./place";
import { placesOf } from "./testing/packages";

const script = readFileSync(fileURLToPath(new URL("../../../../../scripts/athenas/films.mjs", import.meta.url)), "utf8");
const seatOf = (form: BuiltInForm) => {
  const m = new RegExp(`\\b${form}: \\{ x: (\\d+), eyes: \\d+, chin: (\\d+)`).exec(script);
  if (!m) throw new Error(`no seat of ${form}`);
  return [Number(m[1]), Number(m[2])] as const;
};
/** What a small window shows of her, as her own script says it. */
const signOf = (form: BuiltInForm) => {
  const being = readFileSync(fileURLToPath(new URL(`../../../public/athenas/beings/${form}/being.js`, import.meta.url)), "utf8");
  const m = /\bsign: \[(\d+), (\d+), (\d+)\]/.exec(being);
  if (!m) throw new Error(`no sign of ${form}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])] as const;
};
/** Two eyes as far apart as they are, from the point between them and the way they lean. */
const faceOfEleven = (form: BuiltInForm): Face => {
  const { eyes: [x, y], tilt } = PLACE_OF[form];
  const [dx, dy] = [80 * Math.cos(tilt), -80 * Math.sin(tilt)];
  return { eyes: [[x - dx, y - dy], [x + dx, y + dy]] as const, chin: seatOf(form) as Point };
};

const rows = ALL_FORMS.map((form) => {
  const face = faceOfEleven(form);
  const [byRule, byEye] = [placeOfFace(face), PLACE_OF[form]];
  const [frame, own] = [frameOfFace(face), signOf(form)];
  const measure = measureOf(face);
  return {
    form,
    size: byRule.size / byEye.size - 1,
    gain: byRule.gain - byEye.gain,
    tilt: byRule.tilt - byEye.tilt,
    middle: Math.hypot(byRule.middle[0] - byEye.middle[0], byRule.middle[1] - byEye.middle[1]) / measure,
    off: [(own[0] - frame[0]) / measure, (own[1] - frame[1]) / measure] as const,
    half: frame[2] / own[2] - 1,
  };
});
const inTheMiddle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[all.length >> 1]!;
const median = (all: readonly number[]) => inTheMiddle(all.map(Math.abs));
const middleOf = (all: readonly (readonly [number, number])[]) => [inTheMiddle(all.map((p) => p[0])), inTheMiddle(all.map((p) => p[1]))] as const;

describe("the rule for her place, against the fourteen", () => {
  it("comes near to most of them", () => {
    if (process.env.SHOW) console.table(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "number" ? v.toFixed(3) : v]))));
    // a sixth larger or smaller than by eye, in the middle of them, on the stage and in the small window
    expect(median(rows.map((r) => r.size))).toBeLessThan(1 / 6);
    expect(median(rows.map((r) => r.half))).toBeLessThan(1 / 6 + 0.001);
    // what the small window shows was composed by eye, and mostly to one side: the rule is in the middle of all of
    // them, and less than a quarter of a face away from most
    expect(Math.hypot(...middleOf(rows.map((r) => r.off)))).toBeLessThan(0.05);
    expect(median(rows.map((r) => Math.hypot(...r.off)))).toBeLessThan(0.25);
    // of these the middle is that of a head which is turned aside, of a ring or of hills, and not of eyes
    expect(rows.filter((r) => r.middle > 0.01).map((r) => r.form)).toEqual(["glass", "eclipse", "battoulah", "constellation", "ridge", "ink"]);
    for (const r of rows) {
      expect(Math.abs(r.tilt), r.form).toBeLessThan(1e-9);
      expect(Math.abs(r.gain), r.form).toBeLessThanOrEqual(0.1);
    }
  });

  it("is far off only where a head is no measure of who she is", () => {
    // the Narrator has a hood without a face in it, and Breath is mostly the smoke around hers
    expect(rows.filter((r) => Math.abs(r.size) > 0.25).map((r) => r.form)).toEqual(["narrator"]);
    // in the small window the birds and the hills are seen from near, and the hood, the smoke and the ink from farther away
    expect(rows.filter((r) => Math.abs(r.half) > 0.3).map((r) => [r.form, r.half > 0])).toEqual([["flock", true], ["narrator", false], ["breath", false], ["ridge", true], ["ink", false]]);
  });
});

describe("a package", () => {
  it("stands the same wherever her face is in her picture, and however large it is", () => {
    const [near, far] = [placeOf(placesOf()), placeOf(placesOf({ x: 500, y: 300 }))];
    expect(far.size).toBeCloseTo(near.size, 6);
    expect([far.middle[0] - near.middle[0], far.middle[1] - near.middle[1]]).toEqual([116, -100]);
    const twice = <T,>(v: T): T => (typeof v === "number" ? v * 2 : Array.isArray(v) ? v.map(twice) : Object.fromEntries(Object.entries(v as object).map(([k, w]) => [k, twice(w)]))) as T;
    expect(placeOf(twice(placesOf())).size / near.size).toBeCloseTo(2, 6);
  });

  it("is as large as everybody else with a muzzle, or with a face that looks up", () => {
    const usual = placeOf(placesOf()).size;
    // the same head, from its top to its chin, with the eyes much higher in it
    const wolf = placesOf({ y: 300, chin: 340 });
    expect(placeOf({ ...wolf, crown: [384, 100] }).size / usual).toBeCloseTo(1, 6);
    // the way to the chin has all but gone, and the eyes are as far apart as ever
    const lifted = placeOf({ ...placesOf({ chin: 60 }), crown: [384, 350] }).size;
    expect(lifted / usual).toBeGreaterThan(0.7);
    expect(lifted / usual).toBeLessThan(1);
  });

  it("is seen asleep: what lies on the line is not faded out above it", () => {
    const { cutA, cutB } = asleep(placeOf(placesOf()));
    expect(cutB).toBeGreaterThan(0.5);
    expect(cutA).toBeGreaterThan(cutB!);
  });

  it("leans as her eyes do", () => {
    // the eye on the left lies lower: her head leans to the same side as the fourteen with such eyes
    expect(placeOf(placesOf({ tilt: 20 })).tilt).toBeCloseTo(Math.atan2(40, 130), 6);
    expect(placeOf(placesOf()).tilt).toBeCloseTo(0, 6);
  });

  it("sleeps with the ground under her heart on the line", () => {
    const place = placeOf(placesOf());
    const pose = asleep(place);
    expect(pose.dy! * place.size).toBeGreaterThan(400);
    expect(pose.dx).toBeCloseTo(0, 6);
  });

  it("is looked at with her whole face in the small window", () => {
    const [x, y, half] = frameOf(placesOf());
    expect(x).toBe(384);
    expect(y - half).toBeLessThan(400 - 200);
    expect(y + half).toBeGreaterThan(640);
    // nor does it come nearer because somebody looks up
    expect(frameOf(placesOf({ chin: 60 }))[2]).toBeGreaterThan(130);
  });

  it("fills the small window with ears and a muzzle too, and nothing of them is cut off", () => {
    // a wolf: the way from the eyes to the chin is long, and the ears stand above them
    const wolf = { ...placesOf({ y: 454, chin: 476 }), crown: [384, 180] };
    const [, y, half] = frameOf(wolf);
    const high = (half * 14.6) / 12.6; // the window is a little higher than wide
    for (const end of [wolf.crown[1]!, wolf.chin[1]!]) {
      expect(Math.abs(end - y)).toBeLessThan(high * 0.85);
      expect(Math.abs(end - y)).toBeGreaterThan(high * 0.7);
    }
  });
});
