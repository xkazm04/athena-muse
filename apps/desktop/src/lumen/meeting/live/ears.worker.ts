// The worker of her ears: the two small models, and the frames that come straight from the microphone. What she
// makes of them is in ears.ts. Everything stays in this worker's memory, thirty seconds of it.

import { Ears } from "./ears";
import { model, startRuntime, workerSide } from "./engine";
import { type FromEars, type ToEars, whyOf } from "./messages";
import { type InferenceSession, Tensor } from "./vendor/ort.jspi.min.mjs";

const side = workerSide<ToEars, FromEars>();
/** Silero sees the end of the frame before, too. */
const TAIL = 64;
/** On a computer that cannot keep up, what is older than two seconds is let go. */
const WAITING = 60;

let speech: InferenceSession | null = null;
let turn: InferenceSession | null = null;
let state = nothing();
let tail = new Float32Array(TAIL);
let scribe: MessagePort | null = null;

function nothing() {
  return new Tensor("float32", new Float32Array(256), [2, 1, 128]);
}

const ears = new Ears({
  async speech(frame) {
    const input = new Float32Array(TAIL + frame.length);
    input.set(tail);
    input.set(frame, TAIL);
    tail = frame.slice(-TAIL);
    const out = await speech!.run({ input: new Tensor("float32", input, [1, input.length]), state, sr: new Tensor("int64", BigInt64Array.of(16000n), []) });
    state = out.stateN!;
    return Number(out.output!.data[0]);
  },
  afresh: () => void (state = nothing()),
  async turn(picture) {
    const out = await turn!.run({ [turn!.inputNames[0]!]: new Tensor("float32", picture, [1, 80, 800]) });
    return Number(out[turn!.outputNames[0]!]!.data[0]);
  },
  tell: (message, transfer) => side.postMessage(message, transfer),
  write: (what) => scribe?.postMessage(what, [what.sound.buffer]),
});

// ---------- one frame after the other

const frames: Float32Array[] = [];
let busy = false;

async function work() {
  if (busy || !speech || !turn) return;
  busy = true;
  while (frames.length) {
    if (frames.length > WAITING) frames.splice(0, frames.length - WAITING);
    try {
      await ears.hear(frames.shift()!);
    } catch (e) {
      side.postMessage({ t: "trouble", why: whyOf(e) });
    }
  }
  busy = false;
}

side.onmessage = async ({ data: m }) => {
  switch (m.t) {
    case "load":
      try {
        startRuntime(m.files.runtime);
        speech = await model(m.files.speech);
        turn = await model(m.files.turn);
        side.postMessage({ t: "ready" });
      } catch (e) {
        side.postMessage({ t: "no", why: whyOf(e) });
      }
      break;
    case "mic":
      m.port.onmessage = (frame: MessageEvent<Float32Array>) => {
        frames.push(frame.data);
        void work();
      };
      break;
    case "scribe":
      scribe = m.port;
      break;
    case "open":
      ears.open();
      break;
    case "shut":
      ears.shut();
      break;
    case "guard":
      ears.guard(m.on);
      break;
    case "close":
      ears.close(m.id);
      break;
    case "cut":
      ears.cut(m.id, m.part, m.upto);
      break;
    case "relearn":
      ears.relearn();
      break;
  }
};
