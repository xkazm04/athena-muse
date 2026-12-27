// Where the files of her ears and of her quick voice come from. The big ones lie on this computer, and the
// daemon hands them over (`GET /voice/live/{part}/{name}`, ADR 0112); a check can serve them from somewhere
// else. The small ones ship with the app. Nothing is kept in the browser's own storage, and no worker fetches
// anything: the window does it, and gives the bytes away to the worker that needs them.

import { liveFile } from "../../../lib/api";
import type { LivePart } from "../../../lib/contract";
import type { VoiceId } from "../types";
import type { Accent, BookFiles, EarsFiles, ScribeFiles, VoiceFiles } from "./messages";

/** The way to a big file. */
export type Files = (part: LivePart, name: string) => Promise<ArrayBuffer>;
/** The way to a small one, by its place under `public/meeting/`. */
export type Small = (name: string) => Promise<ArrayBuffer>;

export const fromDaemon: Files = async (part, name) => (await liveFile(part, name)).arrayBuffer();

export const shipped: Small = async (name) => {
  const answer = await fetch(`${import.meta.env.BASE_URL}meeting/${name}`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer.arrayBuffer();
};

/** Told after each file: the share of all bytes that is here, 0 to 1. */
export type Progress = (share: number) => void;

/** Fetches some files at once. The sizes only serve to say how far it is. */
async function together(get: (name: string) => Promise<ArrayBuffer>, sizes: Readonly<Record<string, number>>, tell: Progress) {
  const all = Object.values(sizes).reduce((a, b) => a + b);
  let here = 0;
  const files = await Promise.all(
    Object.entries(sizes).map(async ([name, size]) => {
      const file = await get(name);
      here += size;
      tell(here / all);
      return [name, file] as const;
    }),
  );
  const found = new Map(files);
  return (name: string) => found.get(name)!;
}

/** The WebAssembly under all of her models; both parts have it. */
const RUNTIME_FILE = "ort-wasm-simd-threaded.jspi.wasm";
const RUNTIME = { [RUNTIME_FILE]: 17_920_659 };
const EARS = { ...RUNTIME, "silero-vad.onnx": 2_243_022, "smart-turn-v3.2-cpu.onnx": 8_679_182 };
const SCRIBE = { ...RUNTIME, "moonshine-encoder.onnx": 20_513_063, "moonshine-decoder.onnx": 42_498_870 };
const WEIGHTS = { "w1.bin": 27_197_440, "w2.bin": 27_197_440, "w3.bin": 27_062_272 };
const VOICE = { ...RUNTIME, "graph.onnx": 1_517_502, "index.json": 7_687, ...WEIGHTS };

export async function earsFiles(files: Files, tell: Progress): Promise<EarsFiles> {
  const file = await together((name) => files("ears", name), EARS, tell);
  return { runtime: file(RUNTIME_FILE), speech: file("silero-vad.onnx"), turn: file("smart-turn-v3.2-cpu.onnx") };
}

export async function scribeFiles(files: Files, small: Small, tell: Progress): Promise<ScribeFiles> {
  const [file, pieces] = await Promise.all([together((name) => files("ears", name), SCRIBE, tell), small("pieces.json")]);
  return { runtime: file(RUNTIME_FILE), encoder: file("moonshine-encoder.onnx"), decoder: file("moonshine-decoder.onnx"), pieces };
}

export async function voiceFiles(files: Files, tell: Progress): Promise<VoiceFiles> {
  const file = await together((name) => files("voice", name), VOICE, tell);
  return { runtime: file(RUNTIME_FILE), graph: file("graph.onnx"), index: file("index.json"), weights: Object.keys(WEIGHTS).map(file) };
}

/** What makes the quick voice sound like one of the five: half a megabyte of numbers. */
export const styleFile = (files: Files, voice: VoiceId) => files("voice", `${voice.slice(3)}.bin`);

export const accentOf = (voice: VoiceId): Accent => (voice.startsWith("b") ? "gb" : "us");

/** How words sound in one accent. */
export async function bookFiles(small: Small, accent: Accent): Promise<BookFiles> {
  const [words, kinds, letters] = await Promise.all([small(`words/${accent}.bin`), small("words/kinds.bin"), small("words/letters.bin")]);
  return { words, kinds, letters };
}
