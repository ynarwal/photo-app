import { zipChunks, type ZipEntry } from "../../../core/zip-format";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  return crc;
});

export function crc32(crc: number, chunk: Uint8Array): number {
  let value = ~crc;
  for (const byte of chunk) value = (value >>> 8) ^ (CRC_TABLE[(value ^ byte) & 0xff] ?? 0);
  return ~value >>> 0;
}

export type ZipAsk = { ids: string[] | null };

// Which photos a link to the sample's zip asks for, or null when the link goes somewhere else. No ids means every photo.
export function zipAsk(url: URL, token: string): ZipAsk | null {
  if (url.pathname !== `/e/${token}/photos.zip`) return null;
  const ids = url.searchParams.get("ids");
  return { ids: ids === null ? null : ids.split(",") };
}

const EXTENSIONS: Record<string, string> = { "image/svg+xml": "svg" };

export function sampleFileName(guest: string, id: string, contentType: string): string {
  const name = guest.toLowerCase().replace(/[^a-z]+/g, "-");
  return `${name}-${id.slice(-2)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}

export async function zipBlob(entries: ZipEntry[]): Promise<Blob> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for await (const chunk of zipChunks(entries, crc32)) chunks.push(new Uint8Array(chunk));
  return new Blob(chunks, { type: "application/zip" });
}
