import { describe, expect, it } from "vitest";
import { CROP_SIZE, cropTransform, detectorInput, needsBiggerCopy, readFaces, recognizerInput, scaleFace, similarity, toUnitLength, usableFaces, type Face, type Point } from "../src/features/faces/client/_matcher";

const CROP_LANDMARKS: Point[] = [
  { x: 38.2946, y: 51.6963 },
  { x: 73.5318, y: 51.5014 },
  { x: 56.0252, y: 71.7366 },
  { x: 41.5493, y: 92.3655 },
  { x: 70.7299, y: 92.2041 },
];

const faceOf = (width: number): Face => ({ x: 10, y: 20, width, height: width, score: 0.9, landmarks: [{ x: 12, y: 24 }] });

type Cell = { stride: number; cell: number; sure: number; box?: number[]; points?: number[] };

// Model answers for a 64x64 input: every cell unsure except the ones given.
function answers(cells: Cell[]) {
  const outputs: Record<string, Float32Array> = {};
  for (const stride of [8, 16, 32]) {
    const count = (64 / stride) ** 2;
    for (const [name, size] of [["cls", 1], ["obj", 1], ["bbox", 4], ["kps", 10]] as const) outputs[`${name}_${stride}`] = new Float32Array(count * size);
  }
  for (const { stride, cell, sure, box = [0, 0, 0, 0], points = [] } of cells) {
    outputs[`cls_${stride}`]![cell] = sure;
    outputs[`obj_${stride}`]![cell] = sure;
    outputs[`bbox_${stride}`]!.set(box, cell * 4);
    outputs[`kps_${stride}`]!.set(points, cell * 10);
  }
  return (name: string) => outputs[name]!;
}

describe("what the models are given", () => {
  it("pads a photo to a multiple of 32 and puts blue first for the detector", () => {
    const { values, width, height } = detectorInput({ data: new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]), width: 1, height: 2 });
    expect([width, height]).toEqual([32, 32]);
    const plane = 32 * 32;
    expect([values[0], values[plane], values[plane * 2]]).toEqual([3, 2, 1]);
    expect([values[32], values[32 + plane], values[32 + plane * 2]]).toEqual([6, 5, 4]);
    expect(values[1]).toBe(0);
  });

  it("puts red first for the recogniser", () => {
    const data = new Uint8ClampedArray(CROP_SIZE * CROP_SIZE * 4);
    data.set([1, 2, 3, 255, 4, 5, 6, 255]);
    const { values } = recognizerInput(data);
    const plane = CROP_SIZE * CROP_SIZE;
    expect([values[0], values[plane], values[plane * 2]]).toEqual([1, 2, 3]);
    expect([values[1], values[1 + plane], values[1 + plane * 2]]).toEqual([4, 5, 6]);
  });
});

describe("reading the faces found", () => {
  it("turns a sure cell into a face in the photo's pixels, and leaves out unsure ones", () => {
    const box = [0.5, 0.5, Math.log(2), Math.log(3)];
    const points = [0, 0, 1, 0, 0.5, 0.5, 0, 1, 1, 1];
    const faces = readFaces(answers([{ stride: 16, cell: 5, sure: 0.9, box, points }, { stride: 8, cell: 60, sure: 0.5 }]), 64);
    expect(faces).toHaveLength(1);
    const face = faces[0]!;
    expect(face.x).toBeCloseTo(8, 3);
    expect(face.y).toBeCloseTo(0, 3);
    expect(face.width).toBeCloseTo(32, 3);
    expect(face.height).toBeCloseTo(48, 3);
    expect(face.landmarks).toEqual([{ x: 16, y: 16 }, { x: 32, y: 16 }, { x: 24, y: 24 }, { x: 16, y: 32 }, { x: 32, y: 32 }]);
  });

  it("keeps the surest of two answers for one face, and both of two separate faces", () => {
    const wide = [0, 0, Math.log(3), Math.log(3)];
    const same = readFaces(answers([{ stride: 8, cell: 9, sure: 0.8, box: wide }, { stride: 8, cell: 10, sure: 0.95, box: wide }]), 64);
    expect(same.map((face) => face.score.toFixed(2))).toEqual(["0.95"]);
    const apart = readFaces(answers([{ stride: 8, cell: 0, sure: 0.8 }, { stride: 8, cell: 63, sure: 0.95 }]), 64);
    expect(apart).toHaveLength(2);
  });

  it("scales a face and its landmarks back to the full photo", () => {
    expect(scaleFace(faceOf(30), 2)).toEqual({ x: 20, y: 40, width: 60, height: 60, score: 0.9, landmarks: [{ x: 24, y: 48 }] });
  });
});

describe("lining a face up", () => {
  const apply = (landmarks: Point[], { x, y }: Point) => {
    const { a, b, c, d, e, f } = cropTransform(landmarks);
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  };

  it("leaves a face alone that is already in place", () => {
    for (const point of CROP_LANDMARKS) {
      const moved = apply(CROP_LANDMARKS, point);
      expect(moved.x).toBeCloseTo(point.x, 3);
      expect(moved.y).toBeCloseTo(point.y, 3);
    }
  });

  it("undoes a tilt, a resize and a move", () => {
    const tilt = 0.4;
    const photo = CROP_LANDMARKS.map(({ x, y }) => ({ x: 3 * (x * Math.cos(tilt) - y * Math.sin(tilt)) + 200, y: 3 * (x * Math.sin(tilt) + y * Math.cos(tilt)) - 50 }));
    photo.forEach((point, i) => {
      const moved = apply(photo, point);
      expect(moved.x).toBeCloseTo(CROP_LANDMARKS[i]!.x, 3);
      expect(moved.y).toBeCloseTo(CROP_LANDMARKS[i]!.y, 3);
    });
  });
});

describe("comparing faces", () => {
  it("scores the same face 1 whatever its length, and an unrelated one 0", () => {
    const a = toUnitLength(new Float32Array([3, 4]));
    expect(Math.hypot(...a)).toBeCloseTo(1);
    expect(similarity(a, toUnitLength(new Float32Array([6, 8])))).toBeCloseTo(1);
    expect(similarity(a, toUnitLength(new Float32Array([-4, 3])))).toBeCloseTo(0);
  });

  it("asks for the bigger copy only when a face is small, and skips faces too small to compare", () => {
    expect(needsBiggerCopy([])).toBe(false);
    expect(needsBiggerCopy([faceOf(50)])).toBe(false);
    expect(needsBiggerCopy([faceOf(120), faceOf(49)])).toBe(true);
    expect(usableFaces([faceOf(19), faceOf(20)]).map((face) => face.width)).toEqual([20]);
  });
});
