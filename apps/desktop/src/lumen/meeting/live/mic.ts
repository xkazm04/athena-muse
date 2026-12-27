// The microphone in a conversation: open from one touch until the person closes it (ADR 0114). Its sound goes
// straight to her ears, 32 ms at a time, and stays in their memory; nothing is stored here. Beside it goes what
// she plays herself at that moment, so that she can tell her own voice, coming back from the room, from
// somebody's.
//
// The app's other microphone (lumen/voice/recorder.ts) opens for one hold and keeps the samples. This one needs
// that second input and frames of a fixed length and rate, so it is one of its own; the reasons why a microphone
// does not open are the same.

import { MicError, type MicProblem, problemOf } from "../../voice/recorder";
import { FRAME, HZ } from "./tape";

export interface Mic {
  /** Where its frames go from now on. */
  sendTo(port: MessagePort): void;
  /** Her own voice as the second input. */
  hearHer(stream: MediaStream): void;
  /** Really off: the browser's own sign goes out, too. */
  close(): void;
}

/** Opens the microphone. `gone`: it was unplugged, or another program took it. */
export type OpenMic = (gone: () => void) => Promise<Mic>;

const refused = (e: unknown, kind: MicProblem) => Object.assign(new MicError(kind), { cause: e });

/** Runs beside the sound card. A frame holds first the microphone, then what she played: FRAME samples each. */
const FRAMES = `class AthenaEars extends AudioWorkletProcessor {
  constructor() {
    super();
    this.both = new Float32Array(${2 * FRAME});
    this.n = 0;
    this.on = true;
    this.port.onmessage = (e) => {
      if (e.data.to) this.to = e.data.to;
      else this.on = false;
    };
  }
  process([mic, hers]) {
    const x = mic && mic[0];
    const y = hers && hers[0];
    if (!x || !this.to) return this.on;
    for (let i = 0; i < x.length; i++) {
      this.both[this.n] = x[i];
      if (y) this.both[${FRAME} + this.n] = y[i];
      if (++this.n < ${FRAME}) continue;
      this.to.postMessage(this.both, [this.both.buffer]);
      this.both = new Float32Array(${2 * FRAME});
      this.n = 0;
    }
    return this.on;
  }
}
registerProcessor("athena-ears", AthenaEars);`;

let framesUrl: string | null = null;

export const openMic: OpenMic = async (gone) => {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    throw refused(e, problemOf(e));
  }
  const release = () => stream.getTracks().forEach((track) => track.stop());
  let ac: AudioContext | null = null;
  try {
    ac = new AudioContext({ sampleRate: HZ, latencyHint: "interactive" }); // the rate her ears were taught with
    framesUrl ??= URL.createObjectURL(new Blob([FRAMES], { type: "text/javascript" }));
    await ac.audioWorklet.addModule(framesUrl);
    if (ac.state === "suspended") await ac.resume();
    const node = new AudioWorkletNode(ac, "athena-ears", { numberOfInputs: 2, numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    ac.createMediaStreamSource(stream).connect(node);
    stream.getAudioTracks().forEach((track) => (track.onended = gone));
    const context = ac;
    return {
      sendTo: (to) => node.port.postMessage({ to }, [to]),
      hearHer: (hers) => void context.createMediaStreamSource(hers).connect(node, 0, 1),
      close() {
        node.port.postMessage({});
        release();
        void context.close().catch(() => undefined);
      },
    };
  } catch (e) {
    release();
    void ac?.close().catch(() => undefined);
    throw refused(e, "failed");
  }
};
