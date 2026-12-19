// The runtime is loaded from here, never bundled: it names outside hosts, which test/guards.test.ts refuses in the app's own code.
export const RUNTIME_VERSION = "1.31.1";
export const RUNTIME_FOLDER = `/face/ort-${RUNTIME_VERSION}/`;
export const RUNTIME_FILES = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"] as const;
export const RUNTIME_URL = `${RUNTIME_FOLDER}${RUNTIME_FILES[0]}`;
export const DETECTOR_URL = "/face/yunet.ebafce4e3c118d65.onnx";
export const RECOGNIZER_URL = "/face/sface.487a139eb85ccd5f.onnx";
