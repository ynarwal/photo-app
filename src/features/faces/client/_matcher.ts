// The maths around the two face models. YuNet finds faces, and SFace turns a face into 128 numbers that are close for the same person.
// Follows OpenCV's face_detect.cpp and face_recognize.cpp.

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type Point = { x: number; y: number };
export type Face = { x: number; y: number; width: number; height: number; score: number; landmarks: Point[] };
export type ImageInput = { values: Float32Array; width: number; height: number };
export type ReadOutput = (name: string) => Float32Array;

export const CROP_SIZE = 112;
export const MATCH_SCORE = 0.36;

const STRIDES = [8, 16, 32];
const DETECTOR_MULTIPLE = 32;
const FACE_SCORE_MIN = 0.7;
const OVERLAP_MAX = 0.3;
const SMALL_FACE_WIDTH = 50;
const USABLE_FACE_WIDTH = 20;

// Where the eyes, nose and corners of the mouth sit in the crop SFace was trained on.
const CROP_LANDMARKS: Point[] = [
  { x: 38.2946, y: 51.6963 },
  { x: 73.5318, y: 51.5014 },
  { x: 56.0252, y: 71.7366 },
  { x: 41.5493, y: 92.3655 },
  { x: 70.7299, y: 92.2041 },
];

function at(values: ArrayLike<number>, index: number): number {
  return values[index] ?? 0;
}

// YuNet reads blue, green, red, one colour after another, in a size that divides by 32. The extra edge stays black.
export function detectorInput({ data, width, height }: Pixels): ImageInput {
  const paddedWidth = Math.ceil(width / DETECTOR_MULTIPLE) * DETECTOR_MULTIPLE;
  const paddedHeight = Math.ceil(height / DETECTOR_MULTIPLE) * DETECTOR_MULTIPLE;
  const plane = paddedWidth * paddedHeight;
  const values = new Float32Array(plane * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = y * paddedWidth + x;
      values[to] = at(data, from + 2);
      values[to + plane] = at(data, from + 1);
      values[to + plane * 2] = at(data, from);
    }
  }
  return { values, width: paddedWidth, height: paddedHeight };
}

// SFace reads red, green, blue, one colour after another.
export function recognizerInput(data: Uint8ClampedArray): ImageInput {
  const plane = CROP_SIZE * CROP_SIZE;
  const values = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    values[i] = at(data, i * 4);
    values[i + plane] = at(data, i * 4 + 1);
    values[i + plane * 2] = at(data, i * 4 + 2);
  }
  return { values, width: CROP_SIZE, height: CROP_SIZE };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function overlap(a: Face, b: Face): number {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

function withoutRepeats(faces: Face[]): Face[] {
  const kept: Face[] = [];
  for (const face of [...faces].sort((a, b) => b.score - a.score)) {
    const isNew = kept.every((other) => overlap(face, other) < OVERLAP_MAX);
    if (isNew) kept.push(face);
  }
  return kept;
}

// YuNet answers once per cell of three grids. Each cell says how sure it is, and where the face and its landmarks are from there.
export function readFaces(output: ReadOutput, inputWidth: number): Face[] {
  const faces: Face[] = [];
  for (const stride of STRIDES) {
    const isFace = output(`cls_${stride}`);
    const isObject = output(`obj_${stride}`);
    const boxes = output(`bbox_${stride}`);
    const points = output(`kps_${stride}`);
    const columns = inputWidth / stride;
    for (let cell = 0; cell < isFace.length; cell++) {
      const score = Math.sqrt(clamp01(at(isFace, cell)) * clamp01(at(isObject, cell)));
      if (score < FACE_SCORE_MIN) continue;
      const column = cell % columns;
      const row = Math.floor(cell / columns);
      const width = Math.exp(at(boxes, cell * 4 + 2)) * stride;
      const height = Math.exp(at(boxes, cell * 4 + 3)) * stride;
      const x = (column + at(boxes, cell * 4)) * stride - width / 2;
      const y = (row + at(boxes, cell * 4 + 1)) * stride - height / 2;
      const landmarks = CROP_LANDMARKS.map((_, i) => ({
        x: (column + at(points, cell * 10 + i * 2)) * stride,
        y: (row + at(points, cell * 10 + i * 2 + 1)) * stride,
      }));
      faces.push({ x, y, width, height, score, landmarks });
    }
  }
  return withoutRepeats(faces);
}

export function scaleFace(face: Face, scale: number): Face {
  return {
    x: face.x * scale,
    y: face.y * scale,
    width: face.width * scale,
    height: face.height * scale,
    score: face.score,
    landmarks: face.landmarks.map(({ x, y }) => ({ x: x * scale, y: y * scale })),
  };
}

function middle(points: Point[]): Point {
  const sum = points.reduce((total, { x, y }) => ({ x: total.x + x, y: total.y + y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

export type Transform = { a: number; b: number; c: number; d: number; e: number; f: number };

// The turn, resize and move that best puts a face's landmarks where SFace expects them, as a canvas transform.
export function cropTransform(landmarks: Point[]): Transform {
  const from = middle(landmarks);
  const to = middle(CROP_LANDMARKS);
  let along = 0;
  let across = 0;
  let size = 0;
  CROP_LANDMARKS.forEach((target, i) => {
    const landmark = landmarks[i] ?? from;
    const [fromX, fromY] = [landmark.x - from.x, landmark.y - from.y];
    const [toX, toY] = [target.x - to.x, target.y - to.y];
    along += fromX * toX + fromY * toY;
    across += fromX * toY - fromY * toX;
    size += fromX * fromX + fromY * fromY;
  });
  const a = along / size;
  const b = across / size;
  return { a, b, c: -b, d: a, e: to.x - (a * from.x - b * from.y), f: to.y - (b * from.x + a * from.y) };
}

export function toUnitLength(numbers: Float32Array): Float32Array {
  const length = Math.hypot(...numbers);
  return numbers.map((n) => n / length);
}

export function similarity(a: Float32Array, b: Float32Array): number {
  return a.reduce((sum, n, i) => sum + n * at(b, i), 0);
}

// A face in a photo scores as well as it matches the closest of the person's selfies.
export function selfieScore(selfies: readonly Float32Array[], face: Float32Array): number {
  return Math.max(-1, ...selfies.map((selfie) => similarity(selfie, face)));
}

export function needsBiggerCopy(faces: Face[]): boolean {
  return faces.some((face) => face.width < SMALL_FACE_WIDTH);
}

export function usableFaces(faces: Face[]): Face[] {
  return faces.filter((face) => face.width >= USABLE_FACE_WIDTH);
}
