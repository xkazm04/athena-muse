// The worker of the scribe: Moonshine (base), its two halves and the pieces it writes with. How it writes is in
// scribe.ts. Its sound comes straight from her ears, not through the window.

import { model, startRuntime, workerSide } from "./engine";
import { type FromScribe, type Hints, type ScribeFiles, type ToScribe, type Write, whyOf } from "./messages";
import { type Name, type NameRow, nearest, readNames, soundsOf, spellings } from "./names";
import { Pieces } from "./pieces";
import { type Hearing, Scribe } from "./scribe";
import { type InferenceSession, Tensor } from "./vendor/ort.jspi.min.mjs";
import { Words } from "./words/words";

const side = workerSide<ToScribe, FromScribe>();
const json = (file: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(file));

// ---------- Moonshine

type Tensors = Record<string, Tensor>;

/** What the decoder remembers of the pieces before: nothing yet, for so many rows. */
function nothing(rows: number): Tensors {
  const past: Tensors = {};
  for (let layer = 0; layer < 8; layer++)
    for (const half of ["decoder", "encoder"])
      for (const kind of ["key", "value"]) past[`past_key_values.${layer}.${half}.${kind}`] = new Tensor("float32", new Float32Array(0), [rows, 8, 0, 52]);
  return past;
}

function moonshine(encoder: InferenceSession, decoder: InferenceSession): Hearing {
  let heard: Tensor;
  let past: Tensors = {};
  let begun = false;
  return {
    async listen(sound) {
      const out = await encoder.run({ [encoder.inputNames[0]!]: new Tensor("float32", sound, [1, sound.length]) });
      heard = out[encoder.outputNames[0]!]!;
      past = nothing(1);
      begun = false;
    },
    async next(piece) {
      const out = await decoder.run({
        input_ids: new Tensor("int64", BigInt64Array.of(BigInt(piece)), [1, 1]),
        encoder_hidden_states: heard,
        ...past,
        use_cache_branch: new Tensor("bool", [begun], [1]),
      });
      // what it knows of the sound itself is only given back the first time
      for (const [name, value] of Object.entries(out))
        if (name.startsWith("present") && !(begun && name.includes("encoder"))) past[name.replace("present", "past_key_values")] = value;
      begun = true;
      return out.logits!.data as Float32Array;
    },
    async rows(rows, count) {
      const [, frames, width] = heard.dims as [number, number, number];
      const all = new Float32Array(count * frames * width);
      for (let i = 0; i < count; i++) all.set(heard.data as Float32Array, i * frames * width);
      const { logits } = await decoder.run({
        input_ids: new Tensor("int64", rows, [count, rows.length / count]),
        encoder_hidden_states: new Tensor("float32", all, [count, frames, width]),
        ...nothing(count),
        use_cache_branch: new Tensor("bool", [false], [1]),
      });
      return { scores: logits!.data as Float32Array, pieces: logits!.dims[2]! };
    },
  };
}

// ---------- names, by their sound

let names: Name[] = [];
let book: Promise<Words> | null = null;
let hints: Hints = { names: [], short: [], person: false };
const expect = () => scribe?.expect(hints, hints.person ? spellings(names) : []);

// ---------- one piece of speech after the other, the newest first

let scribe: Scribe | null = null;
let busy = false;
/** A piece that is over, and one that still grows. A newer one takes the place of the one before. */
let over: Write | null = null;
let growing: Write | null = null;

async function work() {
  if (busy || !scribe) return;
  busy = true;
  for (let m = over ?? growing; m; m = over ?? growing) {
    if (m === over) {
      over = null;
      if (growing?.id === m.id) growing = null;
    } else growing = null;
    const { id, part, done, upto, sound } = m;
    try {
      const written = await scribe.write(sound, done, () => !done && !!over);
      if (written) side.postMessage({ t: "words", id, part, done, upto, ...written, seconds: sound.length / 16000 });
    } catch (e) {
      side.postMessage({ t: "trouble", id, why: whyOf(e) });
    }
  }
  busy = false;
}

async function load(files: ScribeFiles) {
  startRuntime(files.runtime);
  const pieces = new Pieces(json(files.pieces) as string[]);
  const encoder = await model(files.encoder);
  const decoder = await model(files.decoder);
  const ready = new Scribe(moonshine(encoder, decoder), pieces);
  await ready.write(new Float32Array(16000), false); // the first time is slow: better now than at the first word
  scribe = ready;
  expect();
}

side.onmessage = async ({ data: m }) => {
  switch (m.t) {
    case "load":
      try {
        await load(m.files);
        side.postMessage({ t: "ready" });
        void work();
      } catch (e) {
        side.postMessage({ t: "no", why: whyOf(e) });
      }
      break;
    case "ears":
      m.port.onmessage = (e: MessageEvent<Write>) => {
        if (e.data.done) over = e.data;
        else growing = e.data;
        void work();
      };
      break;
    case "expect":
      hints = m;
      expect();
      break;
    case "names":
      names = readNames(json(m.list) as NameRow[]);
      book = Words.open("us", m.book);
      if (hints.person) expect();
      break;
    case "near": {
      const words = await book?.catch(() => null);
      const list = words ? nearest(m.heard, soundsOf(words.say(m.heard).sounds), names, m.home) : [];
      side.postMessage({ t: "near", ask: m.ask, list: list.map(({ n, d }) => ({ name: n, far: d })) });
      break;
    }
  }
};
