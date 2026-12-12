import { expect, it } from "vitest";
import { prepare as prepareFile } from "../src/client/_prepare";

type Prepare = (file: File) => Promise<unknown>;

async function loadPrepare(bitmaps: { closed: number }[], failDraw: boolean): Promise<Prepare> {
  const createImageBitmap = async (_source: unknown) => {
    const bitmap = { width: 4000, height: 3000, closed: 0, close() { this.closed += 1; } };
    bitmaps.push(bitmap);
    return bitmap;
  };
  const createCanvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: () => { if (failDraw) throw new Error("draw failed"); } }),
    toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])),
  });
  const decodeHeic = async () => ({});
  const tools = { createBitmap: createImageBitmap, createCanvas, decodeHeic };
  return (file) => prepareFile(tools, file);
}

it("closes the decoded bitmap once its copies are drawn", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap of a HEIC photo after drawing the JPEG original", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, false);
  await prepare(new File(["x"], "a.heic", { type: "image/heic" }));
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});

it("closes the bitmap even when drawing fails", async () => {
  const bitmaps: { closed: number }[] = [];
  const prepare = await loadPrepare(bitmaps, true);
  await expect(prepare(new File(["x"], "a.jpg", { type: "image/jpeg" }))).rejects.toThrow("draw failed");
  expect(bitmaps.map((b) => b.closed)).toEqual([1]);
});
