// The runtime under the small models of her ears and of her quick voice, inside a worker of the window. Its
// WebAssembly comes as bytes with the models: a worker here never fetches anything itself.

import * as ort from "./vendor/ort.jspi.min.mjs";

export function startRuntime(wasm: ArrayBuffer) {
  // one file of the runtime is loaded by the runtime itself, so it is only named here
  ort.env.wasm.wasmPaths = { mjs: new URL("./vendor/ort-wasm-simd-threaded.jspi.mjs", import.meta.url).href };
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1; // more would need a window cut off from every other origin
  ort.env.logLevel = "error";
}

/** A model that runs on the processor. */
export const model = (file: ArrayBuffer) =>
  ort.InferenceSession.create(new Uint8Array(file), { executionProviders: ["wasm"], graphOptimizationLevel: "all", logSeverityLevel: 3 });

/** The little of a worker's own world that is needed; the app's types know only windows. */
interface WorkerSide<In, Out> {
  onmessage: ((e: MessageEvent<In>) => void) | null;
  postMessage(message: Out, transfer?: Transferable[]): void;
}

export const workerSide = <In, Out>() => self as unknown as WorkerSide<In, Out>;
