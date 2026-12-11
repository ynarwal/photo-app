// Decodes HEIC in browsers that can't. The event page imports this only when a HEIC file is picked.
// @ts-expect-error heic-decode ships no types
import decode from "heic-decode";

export async function decodeHeic(file: Blob): Promise<ImageData> {
  const { width, height, data } = await decode({ buffer: new Uint8Array(await file.arrayBuffer()) });
  return new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width, height);
}
