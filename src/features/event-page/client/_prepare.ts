// Turns a picked file into the original, a thumbnail and a display copy for upload.
// The browser pieces come in through Tools so this can be tested without a browser.

type Size = { width: number; height: number };
export type Prepared = { original: Blob; originalName: string; thumb: Blob; display: Blob; width: number; height: number };
type Bitmap = { width: number; height: number; close(): void };
export type Canvas = {
  width: number;
  height: number;
  getContext(kind: "2d", options?: { colorSpace: "display-p3" }): { imageSmoothingQuality?: string; fillStyle?: any; fillRect(x: number, y: number, width: number, height: number): void; drawImage(source: any, x: number, y: number, width: number, height: number): void } | null;
  toBlob(done: (blob: Blob | null) => void, type: string, quality: number): void;
};
export type Tools = {
  createBitmap(source: Blob | object, resize?: { resizeWidth?: number; resizeHeight?: number }): Promise<Bitmap>;
  readSize(file: Blob): Promise<{ width: number; height: number } | null>;
  createCanvas(): Canvas;
  decodeHeic(file: Blob): Promise<object>;
};

export class ConverterMissing extends Error {}

const THUMB_SHORT_SIDE = 400;
const THUMB_MAX_LONG_SIDE = 1200;
const DISPLAY_SIZE = 1600;
const DISPLAY_MAX_SIDE = 4096;
const DISPLAY_MAX_PIXELS = 2_500_000;
const PANORAMA_ASPECT = 2;

// Ordinary photos get a 1600px long side. Wider than 2:1, the long side grows until the copy is about 2.5 megapixels, up to 4096px.
export function displayLongSide(size: { width: number; height: number }): number {
  const longSide = Math.max(size.width, size.height);
  const shortSide = Math.min(size.width, size.height);
  const isPanorama = longSide > shortSide * PANORAMA_ASPECT;
  if (!isPanorama) return DISPLAY_SIZE;
  const sideForArea = Math.round(Math.sqrt(DISPLAY_MAX_PIXELS * (longSide / shortSide)));
  return Math.min(DISPLAY_MAX_SIDE, Math.max(DISPLAY_SIZE, sideForArea));
}

export function isHeic(file: File): boolean {
  return /^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

// Safari caps total canvas memory, so each canvas is shrunk to 0x0 as soon as it is done.
function release(canvas: Canvas): void {
  canvas.width = 0;
  canvas.height = 0;
}

// Draws one copy and encodes it. The canvas is released unless keepCanvas is set; then the caller releases it.
async function drawJpeg(tools: Pick<Tools, "createCanvas">, bitmap: Bitmap | Canvas, maxSide: number, quality: number, minSide = Infinity, keepCanvas = false): Promise<{ canvas: Canvas; blob: Blob }> {
  const longSide = Math.max(bitmap.width, bitmap.height);
  const shortSide = Math.min(bitmap.width, bitmap.height);
  const scale = Math.min(1, maxSide / longSide, minSide / shortSide);
  const canvas = tools.createCanvas();
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const context = canvas.getContext("2d", { colorSpace: "display-p3" })!;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("conversion failed"))), "image/jpeg", quality));
    if (!keepCanvas) release(canvas);
    return { canvas, blob };
  } catch (err) {
    release(canvas);
    throw err;
  }
}

// Decodes straight to display size when the file is bigger; falls back to a full decode.
async function decodeForDisplay(tools: Tools, file: File): Promise<{ bitmap: Bitmap; size: Size | null }> {
  const size = await tools.readSize(file).catch(() => null);
  const target = size ? displayLongSide(size) : 0;
  if (!size || Math.max(size.width, size.height) <= target) return { bitmap: await tools.createBitmap(file), size };
  const resize = size.width >= size.height ? { resizeWidth: target } : { resizeHeight: target };
  try {
    return { bitmap: await tools.createBitmap(file, resize), size };
  } catch {
    return { bitmap: await tools.createBitmap(file), size };
  }
}

// size is the original's pixel size when known; null means the bitmap is the full image.
async function readImage(tools: Tools, file: File): Promise<{ bitmap: Bitmap; size: Size | null }> {
  try {
    if (!isHeic(file)) return await decodeForDisplay(tools, file);
    return { bitmap: await tools.createBitmap(file), size: null };
  } catch (err) {
    if (!isHeic(file)) throw err;
  }
  return { bitmap: await tools.createBitmap(await tools.decodeHeic(file)), size: null };
}

// Makes the display copy and the thumbnail of one decoded picture.
export async function drawCopies(tools: Pick<Tools, "createCanvas">, bitmap: Bitmap | Canvas): Promise<{ thumb: Blob; display: Blob }> {
  const { canvas, blob: display } = await drawJpeg(tools, bitmap, displayLongSide(bitmap), 0.85, Infinity, true);
  try {
    // The thumbnail is shrunk from the display-size canvas, never from the full photo.
    const { blob: thumb } = await drawJpeg(tools, canvas, THUMB_MAX_LONG_SIDE, 0.8, THUMB_SHORT_SIDE);
    return { thumb, display };
  } finally {
    release(canvas);
  }
}

export async function prepare(tools: Tools, file: File): Promise<Prepared> {
  const { bitmap, size } = await readImage(tools, file);
  const { width, height } = size ?? bitmap;
  try {
    const { thumb, display } = await drawCopies(tools, bitmap);
    if (!isHeic(file)) return { original: file, originalName: file.name, thumb, display, width, height };
    const original = (await drawJpeg(tools, bitmap, Infinity, 0.92)).blob;
    return { original, originalName: file.name.replace(/\.[^.]*$/, "") + ".jpg", thumb, display, width, height };
  } finally {
    bitmap.close();
  }
}
