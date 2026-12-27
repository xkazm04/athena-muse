// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createMouth, samplesOf, WAVE } from "./mouth";

const HZ = 24000;
const tone = (ms: number, loud: number) => Float32Array.from({ length: (HZ * ms) / 1000 }, (_, i) => Math.sin((i / HZ) * 2 * Math.PI * 200) * loud);
const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap((p) => [...p]));
const TRACK = { ph: "ˈam ", at: [0, 40, 140, 220, 300], w: [], c: [] } as const;

describe("her mouth", () => {
  it("opens as wide as the sound is loud, measured against its own loudest moment", () => {
    const samples = samplesOf(join(tone(200, 0.05), tone(200, 0.2)), HZ);
    const mouth = createMouth();
    expect(mouth.read(samples, TRACK, 100, 400)).toBeCloseTo(0.26, 1);
    expect(mouth.read(samples, TRACK, 300, 400)).toBeGreaterThan(0.98);
    expect(mouth.read(samples, TRACK, 900, 400)).toBe(0);
    expect(mouth.read(samples, TRACK, -50, 400)).toBe(0);
  });

  it("leaves out the silence the coder put in front", () => {
    const samples = samplesOf(join(new Float32Array((HZ * 46) / 1000), tone(200, 0.2)), HZ, 46);
    expect(createMouth().read(samples, TRACK, 60, 200)).toBeGreaterThan(0.95);
  });

  it("shows the shape of the sound, which lies down when she is silent", () => {
    const mouth = createMouth();
    for (let i = 0; i < 12; i++) mouth.read(samplesOf(tone(300, 0.2), HZ), TRACK, 150, 300);
    const high = Math.max(...mouth.wave);
    expect(mouth.wave).toHaveLength(WAVE);
    expect(high).toBeGreaterThan(0.3);
    for (let i = 0; i < 40; i++) mouth.rest();
    expect(Math.max(...mouth.wave)).toBeLessThan(high / 1000);
  });

  it("moves by the names of the sounds where nothing can be heard", () => {
    const mouth = createMouth();
    let open = 0;
    for (let ms = 0; ms < 120; ms += 16) open = mouth.read(null, TRACK, ms, 300);
    expect(open).toBeGreaterThan(0.6);
    for (let ms = 230; ms < 420; ms += 16) open = mouth.read(null, TRACK, ms, 300);
    expect(open).toBeLessThan(0.05);
  });
});
