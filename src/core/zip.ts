import { crc32 as nativeCrc32 } from "node:zlib";
import { countedMedia } from "./clip-words";
import { zipChunks, zipLength, type ZipEntry } from "./zip-format";

export { zipLength, type ZipEntry } from "./zip-format";

// Native, because every byte of a download passes through here and a big event is many gigabytes.
export function crc32(crc: number, chunk: Uint8Array): number {
  return nativeCrc32(chunk, crc);
}

// Store-only zip, streamed one chunk at a time. Zip64 records appear once the zip passes 4 GB or 65534 files; each file must stay under 4 GB.
export function zipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const chunks = zipChunks(entries, crc32);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
  // Cloudflare drops a content-length header unless the body is a FixedLengthStream.
  const length = zipLength(entries);
  return length === null ? stream : stream.pipeThrough(new FixedLengthStream(length));
}

export const WIFI_SUGGESTED_BYTES = 500 * 1024 * 1024;
// Photos uploaded before sizes were stored count as this much.
export const UNKNOWN_PHOTO_BYTES = 3 * 1024 * 1024;

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1000) return `${Math.max(1, Math.round(mb))} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function downloadSummary(count: number, bytes: number, clips = 0): string {
  return `${countedMedia({ photos: count - clips, clips })}, about ${formatBytes(bytes)}`;
}
