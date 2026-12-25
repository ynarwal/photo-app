// Enough of a file's opening to see its kind, including the brands of a HEIF file.
export const OPENING_BYTES = 64;

// HEIC, HEIF and AVIF are all HEIF files, and phones label them loosely, so any of these brands passes for any of the three types.
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "mif2", "avif", "avis"]);

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, to));
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPng(bytes: Uint8Array): boolean {
  return ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n";
}

function isGif(bytes: Uint8Array): boolean {
  const start = ascii(bytes, 0, 6);
  return start === "GIF87a" || start === "GIF89a";
}

function isWebp(bytes: Uint8Array): boolean {
  return ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP";
}

// The ftyp box lists a major brand at 8 and compatible brands from 16 to the box's end.
function isHeif(bytes: Uint8Array): boolean {
  if (ascii(bytes, 4, 8) !== "ftyp") return false;
  const boxEnd = Math.min(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0), bytes.length);
  const brands = [ascii(bytes, 8, 12)];
  for (let at = 16; at + 4 <= boxEnd; at += 4) brands.push(ascii(bytes, at, at + 4));
  return brands.some((brand) => HEIF_BRANDS.has(brand));
}

// Whether a file's opening bytes match the image type it was sent as. Unknown types never match.
export function looksLikeImage(opening: Uint8Array, type: string): boolean {
  if (type === "image/jpeg") return isJpeg(opening);
  if (type === "image/png") return isPng(opening);
  if (type === "image/gif") return isGif(opening);
  if (type === "image/webp") return isWebp(opening);
  const isHeifType = type === "image/heic" || type === "image/heif" || type === "image/avif";
  return isHeifType && isHeif(opening);
}
