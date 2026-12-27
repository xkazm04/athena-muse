// Her voice model, Kokoro-82M on the graphics card: sounds in, speech out, one sentence at a time.

import { type Raw } from "./finish";
import type { VoiceFiles } from "./messages";
import { InferenceSession, Tensor } from "./vendor/ort.jspi.min.mjs";

/** The number the model has for each sound and each mark. */
const NUMBERS = new Map(
  Object.entries({
    ...{ ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10, '"': 11, "(": 12, ")": 13, "“": 14, "”": 15, " ": 16, "\u0303": 17 },
    ...{ ʣ: 18, ʥ: 19, ʦ: 20, ʨ: 21, ᵝ: 22, "\uAB67": 23, A: 24, I: 25, O: 31, Q: 33, S: 35, T: 36, W: 39, Y: 41, ᵊ: 42 },
    ...{ a: 43, b: 44, c: 45, d: 46, e: 47, f: 48, h: 50, i: 51, j: 52, k: 53, l: 54, m: 55, n: 56, o: 57, p: 58, q: 59, r: 60, s: 61, t: 62 },
    ...{ u: 63, v: 64, w: 65, x: 66, y: 67, z: 68, ɑ: 69, ɐ: 70, ɒ: 71, æ: 72, β: 75, ɔ: 76, ɕ: 77, ç: 78, ɖ: 80, ð: 81, ʤ: 82, ə: 83 },
    ...{ ɚ: 85, ɛ: 86, ɜ: 87, ɟ: 90, ɡ: 92, ɥ: 99, ɨ: 101, ɪ: 102, ʝ: 103, ɯ: 110, ɰ: 111, ŋ: 112, ɳ: 113, ɲ: 114, ɴ: 115, ø: 116 },
    ...{ ɸ: 118, θ: 119, œ: 120, ɹ: 123, ɾ: 125, ɻ: 126, ʁ: 128, ɽ: 129, ʂ: 130, ʃ: 131, ʈ: 132, ʧ: 133, ʊ: 135, ʋ: 136, ʌ: 138 },
    ...{ ɣ: 139, ɤ: 140, χ: 142, ʎ: 143, ʒ: 147, ʔ: 148, ˈ: 156, ˌ: 157, ː: 158, ʰ: 162, ʲ: 164, "↓": 169, "→": 171, "↗": 172, "↘": 173, ᵻ: 177 },
  }),
);
const MARKS = ' .,;:!?—…"“”()';
/** So many sounds fit into one piece; a style has one row of numbers for each length. */
const MOST = 509;
const ROW = 256;

/** There is something to be heard in it, not only marks. */
export const audible = (sounds: string) => [...sounds].some((c) => NUMBERS.has(c) && !MARKS.includes(c));

/** What lies in the weights: their shapes and places, and the few steps that stay on the processor. */
interface Index {
  floats: number;
  cpu: string[];
  t: [shape: number[], channels: number, lastAxis: number, at: number, to: number][];
}

/** The weights travel in 8 bits, with one scale for each channel. The model wants them in 32. */
function widened(parts: readonly ArrayBuffer[], { floats, t }: Index): Uint8Array {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    all.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  const small = new Int8Array(all.buffer);
  const out = new Float32Array(floats);
  for (const [shape, channels, lastAxis, begins, to] of t) {
    const scale = new Float32Array(all.buffer.slice(begins, begins + 4 * channels));
    const from = begins + 4 * channels;
    const n = shape.reduce((a, b) => a * b, 1);
    const each = n / channels;
    if (lastAxis) for (let i = 0; i < n; i++) out[to + i] = small[from + i]! * scale[i % channels]!;
    else
      for (let c = 0; c < channels; c++) {
        const s = scale[c]!;
        for (let i = c * each; i < (c + 1) * each; i++) out[to + i] = small[from + i]! * s;
      }
  }
  return new Uint8Array(out.buffer);
}

interface Graphics {
  requestAdapter(how: { powerPreference: "high-performance" }): Promise<object | null>;
}

export class Kokoro {
  private constructor(private readonly session: InferenceSession) {}

  static async start({ graph, index, weights }: VoiceFiles): Promise<Kokoro> {
    const graphics = (navigator as { gpu?: Graphics }).gpu;
    if (!(await graphics?.requestAdapter({ powerPreference: "high-performance" }))) throw new Error("no graphics card to run her voice on");
    const known = JSON.parse(new TextDecoder().decode(index)) as Index;
    const session = await InferenceSession.create(new Uint8Array(graph), {
      executionProviders: [{ name: "webgpu", forceCpuNodeNames: known.cpu }],
      graphOptimizationLevel: "all",
      externalData: [{ path: "w.bin", data: widened(weights, known) }],
      logSeverityLevel: 3,
    });
    return new Kokoro(session);
  }

  /** `style`: the numbers that make it one of the five voices. */
  async speak(sounds: string, style: Float32Array): Promise<Raw> {
    const letters = [...sounds.slice(0, MOST)].flatMap((c, i) => (NUMBERS.has(c) ? [i] : []));
    const numbers = [0, ...letters.map((i) => NUMBERS.get(sounds[i]!)!), 0];
    const row = Math.max(0, letters.length - 1) * ROW;
    const [text, voice, speed] = this.session.inputNames as [string, string, string];
    const out = await this.session.run({
      [text]: new Tensor("int64", BigInt64Array.from(numbers.map(BigInt)), [1, numbers.length]),
      [voice]: new Tensor("float32", style.slice(row, row + ROW), [1, ROW]),
      [speed]: new Tensor("float32", Float32Array.of(1), [1]),
    });
    const [speech, steps] = this.session.outputNames.map((name) => out[name]!) as [Tensor, Tensor];
    const raw = { y: Float32Array.from((await speech.getData()) as Float32Array), steps: Float32Array.from((await steps.getData()) as Float32Array, Math.round), letters };
    speech.dispose();
    steps.dispose();
    return raw;
  }
}
