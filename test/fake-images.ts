// Bytes that open like a real image of each type, so uploads pass the server's check of a file's opening bytes.
const OPENINGS: Record<string, number[]> = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/gif": [...new TextEncoder().encode("GIF89a")],
  "image/webp": [...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBP")],
  "image/heic": [0, 0, 0, 0x18, ...new TextEncoder().encode("ftypheic"), 0, 0, 0, 0, ...new TextEncoder().encode("mif1heic")],
  "image/heif": [0, 0, 0, 0x14, ...new TextEncoder().encode("ftypmif1"), 0, 0, 0, 0, ...new TextEncoder().encode("heic")],
  "image/avif": [0, 0, 0, 0x14, ...new TextEncoder().encode("ftypavif"), 0, 0, 0, 0, ...new TextEncoder().encode("mif1")],
};

// The opening of an image of this type, followed by `rest`.
export function imageBytes(type: string, rest: ArrayLike<number> = []): Uint8Array<ArrayBuffer> {
  const opening = OPENINGS[type];
  if (!opening) throw new Error(`no fake opening for ${type}`);
  return new Uint8Array([...opening, ...Array.from(rest)]);
}

// Exactly `size` bytes that open like an image of this type, for tests about sizes. `size` must fit the opening.
export function imageOfSize(type: string, size: number, fill = 0): Uint8Array<ArrayBuffer> {
  const opening = imageBytes(type);
  if (size < opening.length) throw new Error(`${type} needs at least ${opening.length} bytes`);
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set(opening);
  return bytes;
}
