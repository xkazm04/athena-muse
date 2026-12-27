// The microphone in a conversation: open from one touch until the person closes it (ADR 0114). Its sound goes
// straight to her ears, 32 ms at a time, and stays in their memory; nothing is stored here. Beside it goes what
// she plays herself at that moment, so that she can tell her own voice, coming back from the room, from
// somebody's.
//
// The app's other microphone (lumen/voice/recorder.ts) opens for one hold and keeps the samples. This one needs
// that second input and frames of a fixed length and rate, so it is one of its own; the reasons why a microphone
// does not open are the same.

import { MicError, type MicProblem, problemOf } from "../../voice/recorder";
import framesUrl from "./ears.worklet.js?url&no-inline";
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
    await ac.audioWorklet.addModule(framesUrl);
    if (ac.state === "suspended") await ac.resume();
    const node = new AudioWorkletNode(ac, "athena-ears", { numberOfInputs: 2, numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit", processorOptions: { size: FRAME } });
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
