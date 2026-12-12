// Turns a picked file into the original, a thumbnail and a display copy for upload.
// The browser pieces come in through Tools so this can be tested without a browser.

export type Prepared = { original: Blob; originalName: string; thumb: Blob; display: Blob };
type Bitmap = { width: number; height: number; close(): void };
type Canvas = {
  width: number;
  height: number;
  getContext(kind: "2d"): { drawImage(bitmap: Bitmap, x: number, y: number, width: number, height: number): void } | null;
  toBlob(done: (blob: Blob | null) => void, type: string, quality: number): void;
};
export type Tools = {
  createBitmap(source: Blob | object): Promise<Bitmap>;
  createCanvas(): Canvas;
  decodeHeic(file: Blob): Promise<object>;
};

const THUMB_SIZE = 400;
const DISPLAY_SIZE = 1600;

export function isHeic(file: File): boolean {
  return /^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

function drawJpeg(tools: Tools, bitmap: Bitmap, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = tools.createCanvas();
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion failed"))), "image/jpeg", quality));
}

async function readImage(tools: Tools, file: File): Promise<Bitmap> {
  try {
    return await tools.createBitmap(file);
  } catch (err) {
    if (!isHeic(file)) throw err;
  }
  return tools.createBitmap(await tools.decodeHeic(file));
}

export async function prepare(tools: Tools, file: File): Promise<Prepared> {
  const bitmap = await readImage(tools, file);
  try {
    const thumb = await drawJpeg(tools, bitmap, THUMB_SIZE, 0.8);
    const display = await drawJpeg(tools, bitmap, DISPLAY_SIZE, 0.85);
    if (!isHeic(file)) return { original: file, originalName: file.name, thumb, display };
    const original = await drawJpeg(tools, bitmap, Infinity, 0.92);
    return { original, originalName: file.name.replace(/\.[^.]*$/, "") + ".jpg", thumb, display };
  } finally {
    bitmap.close();
  }
}
