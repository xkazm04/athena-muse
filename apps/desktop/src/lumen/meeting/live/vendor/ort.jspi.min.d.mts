// The parts of ONNX Runtime Web that her ears and her quick voice use. Written for this folder, not by its makers.

export interface Tensor {
  readonly data: Float32Array | BigInt64Array | Uint8Array;
  readonly dims: readonly number[];
  /** The numbers, also where they still lie on the graphics card. */
  getData(): Promise<Float32Array | BigInt64Array | Uint8Array>;
  dispose(): void;
}

export const Tensor: {
  new (type: "float32", data: Float32Array, dims: readonly number[]): Tensor;
  new (type: "int64", data: BigInt64Array, dims: readonly number[]): Tensor;
  new (type: "bool", data: readonly boolean[], dims: readonly number[]): Tensor;
};

export interface InferenceSession {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
  run(feeds: Readonly<Record<string, Tensor>>): Promise<Record<string, Tensor>>;
  release(): Promise<void>;
}

export interface SessionOptions {
  executionProviders?: readonly ("wasm" | { name: "webgpu"; forceCpuNodeNames?: readonly string[] })[];
  graphOptimizationLevel?: "disabled" | "basic" | "extended" | "all";
  logSeverityLevel?: 0 | 1 | 2 | 3 | 4;
  externalData?: readonly { path: string; data: Uint8Array }[];
}

export const InferenceSession: {
  create(model: Uint8Array, options?: SessionOptions): Promise<InferenceSession>;
};

export const env: {
  logLevel: "verbose" | "info" | "warning" | "error" | "fatal";
  wasm: { wasmPaths?: string | { mjs?: string; wasm?: string }; wasmBinary?: ArrayBuffer; numThreads?: number };
};
