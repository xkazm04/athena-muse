# ONNX Runtime Web 1.31.1

`ort.jspi.min.mjs` and `ort-wasm-simd-threaded.jspi.mjs` are the two JavaScript files of
[ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1. Copyright (c) Microsoft Corporation,
MIT License. One thing was taken out: the last line of the first file, which named a source map that is not
here, so the development server warned about it at every start. They run the small models of her ears and of her quick voice (ADR 0112) inside
the window. The third file, the WebAssembly itself, is large and comes from the daemon with the models.

`ort.jspi.min.d.mts` is ours: the types of the few parts that are used here.
