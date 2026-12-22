// A recording as hearing on this computer takes it (ADR 0069): 16 kHz, mono, 16-bit PCM in a WAV, at most
// VOICE_HEAR_MAX_S seconds. The microphone gives float samples at its own rate (48 kHz is usual), so they
// are brought down here: each output sample is the mean of the input it covers (a box filter, enough to keep
// a voice's band clear of what 16 kHz cannot hold), then the floats are clipped and written as integers.

import { VOICE_HEAR_MAX_S } from "../../lib/contract";

export const HEAR_HZ = 16000;

/** Joins the chunks the microphone gave into one run of samples. */
export function joined(chunks: readonly Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** `input` at `from` Hz as samples at `to` Hz (to <= from: each one the mean of what it covers). */
export function resampled(input: Float32Array, from: number, to = HEAR_HZ): Float32Array {
  if (from === to) return input.slice();
  const ratio = from / to;
  const n = Math.floor(input.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const start = i * ratio;
    const end = Math.min(input.length, start + ratio);
    if (ratio <= 1) {
      // up: linear between the two neighbours
      const j = Math.floor(start);
      const f = start - j;
      out[i] = input[j]! * (1 - f) + (input[j + 1] ?? input[j]!) * f;
      continue;
    }
    let sum = 0;
    let weight = 0;
    for (let j = Math.floor(start); j < Math.ceil(end); j++) {
      const w = Math.min(j + 1, end) - Math.max(j, start);
      sum += input[j]! * w;
      weight += w;
    }
    out[i] = weight ? sum / weight : 0;
  }
  return out;
}

/** 16-bit mono PCM in a WAV, the samples clipped to [-1, 1]. */
export function wavOf(samples: Float32Array, hz = HEAR_HZ): Blob {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(bytes);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true); // the format chunk's size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // one channel
  v.setUint32(24, hz, true);
  v.setUint32(28, hz * 2, true); // bytes a second
  v.setUint16(32, 2, true); // bytes a frame
  v.setUint16(34, 16, true); // bits a sample
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

/** The recording the daemon takes: brought to 16 kHz, cut at the longest it allows. */
export function recordingOf(chunks: readonly Float32Array[], hz: number): Blob {
  const at16 = resampled(joined(chunks), hz);
  return wavOf(at16.length > VOICE_HEAR_MAX_S * HEAR_HZ ? at16.subarray(0, VOICE_HEAR_MAX_S * HEAR_HZ) : at16);
}

/** How loud a chunk is, 0 to 1: its RMS, scaled so ordinary speech fills most of a meter. */
export function levelOf(chunk: Float32Array): number {
  if (!chunk.length) return 0;
  let sum = 0;
  for (const x of chunk) sum += x * x;
  return Math.min(1, Math.sqrt(sum / chunk.length) * 4);
}

/** Seconds a run of chunks holds at `hz`. */
export function secondsOf(chunks: readonly Float32Array[], hz: number): number {
  return chunks.reduce((n, c) => n + c.length, 0) / hz;
}
