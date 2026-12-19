// Module worker that finds and compares faces off the main thread. See dom/face-checker.ts for the other side.

import type { InferenceSession } from "onnxruntime-web/wasm";
import { DETECTOR_URL, RECOGNIZER_URL, RUNTIME_FOLDER, RUNTIME_URL } from "./_face-files";
import { CROP_SIZE, cropTransform, detectorInput, needsBiggerCopy, readFaces, recognizerInput, scaleFace, selfieScore, toUnitLength, usableFaces, type Face, type ImageInput } from "./_matcher";
import { noTime, type StepTimes } from "./_tally";
import type { CheckReply, CheckRequest, PhotoResult, SelfieResult } from "./dom/face-checker";

const THUMB_LONG_SIDE = 640;
const BIGGER_COPY_LONG_SIDE = 1280;
const LOG_ERRORS_ONLY = 3;

// Safari slows to a crawl when every face gets a new canvas, so all drawing happens on these two.
const photoCanvas = new OffscreenCanvas(1, 1);
const cropCanvas = new OffscreenCanvas(CROP_SIZE, CROP_SIZE);

type Models = { detect(input: ImageInput): Promise<(name: string) => Float32Array>; describe(input: ImageInput): Promise<Float32Array> };

let models: Promise<Models> | null = null;
let myFaces: Float32Array[] = [];
let times = noTime();

async function timed<T>(step: keyof StepTimes, work: () => T | Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await work();
  } finally {
    times[step] += performance.now() - started;
  }
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser can't draw off the page.");
  return context;
}

function floats(outputs: InferenceSession.OnnxValueMapType, name: string): Float32Array {
  const data = outputs[name]?.data;
  if (!(data instanceof Float32Array)) throw new Error(`The face model gave no ${name}.`);
  return data;
}

async function loadModels(): Promise<Models> {
  const ort: typeof import("onnxruntime-web/wasm") = await import(/* @vite-ignore */ RUNTIME_URL);
  ort.env.wasm.wasmPaths = RUNTIME_FOLDER;
  ort.env.wasm.numThreads = 1;
  // SFace's weights are stored small. This unpacks them once at load, which makes each face three times faster.
  const options: InferenceSession.SessionOptions = { executionProviders: ["wasm"], logSeverityLevel: LOG_ERRORS_ONLY, extra: { session: { disable_quant_qdq: "1" } } };
  const [detector, recognizer] = await Promise.all([ort.InferenceSession.create(DETECTOR_URL, options), ort.InferenceSession.create(RECOGNIZER_URL, options)]);
  const tensor = ({ values, width, height }: ImageInput) => new ort.Tensor("float32", values, [1, 3, height, width]);
  return {
    detect: async (input) => {
      const outputs = await detector.run({ input: tensor(input) });
      return (name) => floats(outputs, name);
    },
    describe: async (input) => toUnitLength(floats(await recognizer.run({ data: tensor(input) }), "fc1")),
  };
}

function ready(): Promise<Models> {
  models ??= loadModels().catch((error: unknown) => {
    models = null;
    throw error;
  });
  return models;
}

// Faces are measured in the bitmap's own pixels, so each crop comes from the sharpest copy there is.
async function facesIn(bitmap: ImageBitmap, longSide: number): Promise<Face[]> {
  const { detect } = await ready();
  const scale = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height));
  photoCanvas.width = Math.max(1, Math.round(bitmap.width * scale));
  photoCanvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = context2d(photoCanvas);
  const pixels = await timed("drawPhoto", () => {
    context.drawImage(bitmap, 0, 0, photoCanvas.width, photoCanvas.height);
    return context.getImageData(0, 0, photoCanvas.width, photoCanvas.height);
  });
  return timed("findFaces", async () => {
    const input = detectorInput(pixels);
    return readFaces(await detect(input), input.width).map((face) => scaleFace(face, 1 / scale));
  });
}

async function describeFace(bitmap: ImageBitmap, face: Face): Promise<Float32Array> {
  const { describe } = await ready();
  const context = context2d(cropCanvas);
  const crop = await timed("drawFaces", () => {
    context.resetTransform();
    context.clearRect(0, 0, CROP_SIZE, CROP_SIZE);
    context.imageSmoothingQuality = "high";
    context.setTransform(cropTransform(face.landmarks));
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, CROP_SIZE, CROP_SIZE);
  });
  return timed("compareFaces", () => describe(recognizerInput(crop.data)));
}

async function readSelfie(file: Blob): Promise<SelfieResult> {
  const started = performance.now();
  await ready();
  const loadSeconds = (performance.now() - started) / 1000;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const faces = await facesIn(bitmap, THUMB_LONG_SIDE);
    const [face] = faces;
    const mine = face && faces.length === 1 ? await describeFace(bitmap, face) : null;
    myFaces = mine ? [mine] : [];
    return { faces: faces.length, loadSeconds, face: mine };
  } finally {
    bitmap.close();
  }
}

async function fetchPhoto(url: string): Promise<{ bitmap: ImageBitmap; bytes: number }> {
  const blob = await timed("download", async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`A photo answered ${response.status}.`);
    return response.blob();
  });
  return { bitmap: await timed("openPhoto", () => createImageBitmap(blob, { imageOrientation: "from-image" })), bytes: blob.size };
}

async function bestScore(bitmap: ImageBitmap, faces: Face[], mine: Float32Array[]): Promise<number> {
  let best = -1;
  for (const face of faces) best = Math.max(best, selfieScore(mine, await describeFace(bitmap, face)));
  return best;
}

async function scorePhoto(url: string, longSide: number, mine: Float32Array[]): Promise<Omit<PhotoResult, "times">> {
  const { bitmap, bytes } = await fetchPhoto(url);
  try {
    const all = await facesIn(bitmap, longSide);
    const isThumb = longSide === THUMB_LONG_SIDE;
    if (isThumb && needsBiggerCopy(all)) return { score: -1, faces: all.length, bytes, usedBiggerCopy: true };
    const faces = usableFaces(all);
    return { score: await bestScore(bitmap, faces, mine), faces: faces.length, bytes, usedBiggerCopy: !isThumb };
  } finally {
    bitmap.close();
  }
}

async function checkPhoto(photoUrl: string): Promise<PhotoResult> {
  if (myFaces.length === 0) throw new Error("Take a selfie first.");
  times = noTime();
  const thumb = await scorePhoto(`${photoUrl}/thumb`, THUMB_LONG_SIDE, myFaces);
  if (!thumb.usedBiggerCopy) return { ...thumb, times };
  const bigger = await scorePhoto(`${photoUrl}/display`, BIGGER_COPY_LONG_SIDE, myFaces);
  return { ...bigger, bytes: thumb.bytes + bigger.bytes, times };
}

async function answer(request: CheckRequest): Promise<CheckReply> {
  const { id } = request;
  try {
    if (request.job === "selfie") return { id, job: "selfie", result: await readSelfie(request.file) };
    if (request.job === "faces") {
      await ready();
      myFaces = request.faces;
      return { id, job: "faces" };
    }
    return { id, job: "photo", result: await checkPhoto(request.photoUrl) };
  } catch (error) {
    return { id, job: "failed", message: error instanceof Error ? error.message : "failed" };
  }
}

self.onmessage = async (event: MessageEvent<CheckRequest>) => self.postMessage(await answer(event.data));
