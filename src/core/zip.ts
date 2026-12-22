import { crc32 as nativeCrc32 } from "node:zlib";
import { countedMedia } from "./clip-words";

export type ZipEntry = { name: string; time: number; size?: number; open: () => Promise<ReadableStream<Uint8Array> | null> };

// Native, because every byte of a download passes through here and a big event is many gigabytes.
export function crc32(crc: number, chunk: Uint8Array): number {
  return nativeCrc32(chunk, crc);
}

function dosDateTime(ms: number): { date: number; time: number } {
  const d = new Date(Math.max(ms, Date.UTC(1980, 0, 1)));
  return {
    date: ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
  };
}

function record(size: number, name: Uint8Array | null, fill: (v: DataView) => void): Uint8Array {
  const out = new Uint8Array(size + (name?.length ?? 0));
  fill(new DataView(out.buffer));
  if (name) out.set(name, size);
  return out;
}

const MAX_32 = 0xfffffffe;
const MAX_16 = 0xfffe;
const FLAGS = 0x0808; // sizes follow the data; names are UTF-8

const DELETED_NOTE = "This photo was deleted while the zip was downloading.\n";
const NOTE_CHUNK_BYTES = 64 * 1024;

// Stands in for a file deleted since its size was promised, so the download still ends at the promised byte.
function deletedNote(name: string, size: number): { name: string; body: ReadableStream<Uint8Array> } {
  let left = size;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (left === 0) return controller.close();
      const text = left === size ? DELETED_NOTE : "";
      const bytes = Math.min(left, NOTE_CHUNK_BYTES);
      controller.enqueue(new TextEncoder().encode(text.padEnd(bytes, "\n").slice(0, bytes)));
      left -= bytes;
    },
  });
  // The name keeps its length too.
  return { name: name.slice(0, -4).replace(/\.$/, "-") + ".txt", body };
}

async function* zipChunks(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const central: Uint8Array[] = [];
  let offset = 0;
  let pending = entries[0]?.open();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const opening = pending!;
    // Start the next open now so its R2 round trip overlaps this entry's streaming.
    pending = entries[i + 1]?.open();
    pending?.catch(() => {});
    const opened = await opening;
    if (!opened && entry.size === undefined) continue;
    const file = opened ? { name: entry.name, body: opened } : deletedNote(entry.name, entry.size ?? 0);
    const name = encoder.encode(file.name);
    const { date, time } = dosDateTime(entry.time);
    const header = record(30, name, (v) => {
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, FLAGS, true);
      v.setUint16(10, time, true);
      v.setUint16(12, date, true);
      v.setUint16(26, name.length, true);
    });
    yield header;
    let crc = 0;
    let size = 0;
    const reader = file.body.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      crc = crc32(crc, r.value);
      size += r.value.length;
      yield r.value;
    }
    yield record(16, null, (v) => {
      v.setUint32(0, 0x08074b50, true);
      v.setUint32(4, crc, true);
      v.setUint32(8, size, true);
      v.setUint32(12, size, true);
    });
    const needsZip64 = offset > MAX_32;
    const extra = needsZip64
      ? record(12, null, (v) => {
          v.setUint16(0, 0x0001, true);
          v.setUint16(2, 8, true);
          v.setBigUint64(4, BigInt(offset), true);
        })
      : new Uint8Array(0);
    const versionNeeded = needsZip64 ? 45 : 20;
    const entryRecord = record(46, name, (v) => {
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, versionNeeded, true);
      v.setUint16(6, versionNeeded, true);
      v.setUint16(8, FLAGS, true);
      v.setUint16(12, time, true);
      v.setUint16(14, date, true);
      v.setUint32(16, crc, true);
      v.setUint32(20, size, true);
      v.setUint32(24, size, true);
      v.setUint16(28, name.length, true);
      v.setUint16(30, extra.length, true);
      v.setUint32(42, needsZip64 ? 0xffffffff : offset, true);
    });
    const withExtra = new Uint8Array(entryRecord.length + extra.length);
    withExtra.set(entryRecord);
    withExtra.set(extra, entryRecord.length);
    central.push(withExtra);
    offset += header.length + size + 16;
  }
  let centralSize = 0;
  for (const c of central) {
    centralSize += c.length;
    yield c;
  }
  const needsZip64End = offset > MAX_32 || centralSize > MAX_32 || central.length > MAX_16;
  if (needsZip64End) {
    yield record(56, null, (v) => {
      v.setUint32(0, 0x06064b50, true);
      v.setBigUint64(4, 44n, true);
      v.setUint16(12, 45, true);
      v.setUint16(14, 45, true);
      v.setBigUint64(24, BigInt(central.length), true);
      v.setBigUint64(32, BigInt(central.length), true);
      v.setBigUint64(40, BigInt(centralSize), true);
      v.setBigUint64(48, BigInt(offset), true);
    });
    yield record(20, null, (v) => {
      v.setUint32(0, 0x07064b50, true);
      v.setBigUint64(8, BigInt(offset + centralSize), true);
      v.setUint32(16, 1, true);
    });
    yield record(22, null, (v) => {
      v.setUint32(0, 0x06054b50, true);
      v.setUint16(8, 0xffff, true);
      v.setUint16(10, 0xffff, true);
      v.setUint32(12, 0xffffffff, true);
      v.setUint32(16, 0xffffffff, true);
    });
    return;
  }
  yield record(22, null, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, central.length, true);
    v.setUint16(10, central.length, true);
    v.setUint32(12, centralSize, true);
    v.setUint32(16, offset, true);
  });
}

// Exact byte length of the zip, or null when any size is unknown or the zip would need Zip64.
export function zipLength(entries: ZipEntry[]): number | null {
  const encoder = new TextEncoder();
  let total = 22;
  for (const entry of entries) {
    if (entry.size === undefined) return null;
    const nameLength = encoder.encode(entry.name).length;
    total += 30 + nameLength + entry.size + 16 + 46 + nameLength;
  }
  const needsZip64 = total > MAX_32 || entries.length > MAX_16;
  return needsZip64 ? null : total;
}

// Store-only zip, streamed one chunk at a time. Zip64 records appear once the zip passes 4 GB or 65534 files; each file must stay under 4 GB.
export function zipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const chunks = zipChunks(entries);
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
