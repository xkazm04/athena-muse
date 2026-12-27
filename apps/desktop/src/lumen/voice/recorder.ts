// The microphone, opened for one hold and closed at its end (ADR 0096): nothing listens between holds, and
// the system's microphone light goes out with the last track. The permission is asked by the platform the
// first time the person holds to talk, never before; the answer is the platform's to keep.
//
// The samples come through an AudioWorklet made from a few lines of text (no file to serve), or a
// ScriptProcessor where the worklet is missing; both feed a silent gain so the graph runs without a sound.

import { levelOf } from "./wav";

export type MicProblem = "denied" | "none" | "busy" | "unavailable" | "failed";

export class MicError extends Error {
  readonly kind: MicProblem;
  constructor(kind: MicProblem) {
    super(kind);
    this.name = "MicError";
    this.kind = kind;
  }
}

/** One hold's recording. */
export interface Take {
  /** The microphone's own stream, for a ChatGPT session to send. */
  readonly stream: MediaStream;
  /** Ends it: the samples and their rate. */
  stop(): { chunks: Float32Array[]; hz: number };
  /** Ends it, nothing kept. */
  cancel(): void;
}

export type OpenMic = (onLevel: (level: number) => void, keep?: boolean) => Promise<Take>;

const TAP = `class AthenaTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(2048); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("athena-tap", AthenaTap);`;

let tapUrl: string | null = null;

/** What the browser's refusal means. */
export function problemOf(e: unknown): MicProblem {
  const name = e instanceof DOMException || e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "failed";
}

/** Opens the microphone; `keep` holds the samples (hearing on this computer), else only the level is read. */
export const openMic: OpenMic = async (onLevel, keep = true) => {
  const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  if (!media?.getUserMedia || typeof AudioContext === "undefined") throw new MicError("unavailable");
  let stream: MediaStream;
  try {
    stream = await media.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    throw new MicError(problemOf(e));
  }
  const ctx = new AudioContext();
  const chunks: Float32Array[] = [];
  const take = (c: Float32Array) => {
    if (keep) chunks.push(c);
    onLevel(levelOf(c));
  };
  const source = ctx.createMediaStreamSource(stream);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);
  let tap: AudioNode;
  try {
    if (!ctx.audioWorklet) throw new Error("no worklet");
    tapUrl ??= URL.createObjectURL(new Blob([TAP], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(tapUrl);
    const node = new AudioWorkletNode(ctx, "athena-tap");
    node.port.onmessage = (m: MessageEvent<Float32Array>) => take(m.data);
    tap = node;
  } catch {
    const node = ctx.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = (e) => take(new Float32Array(e.inputBuffer.getChannelData(0)));
    tap = node;
  }
  source.connect(tap);
  tap.connect(mute);
  if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    source.disconnect();
    tap.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void ctx.close().catch(() => undefined);
  };
  return {
    stream,
    stop: () => {
      const hz = ctx.sampleRate;
      close();
      return { chunks, hz };
    },
    cancel: () => {
      close();
      chunks.length = 0;
    },
  };
};
