import { describe, expect, it } from "vitest";
import { zipStream, type ZipEntry } from "../src/core/zip";

const ZERO_CHUNK = new Uint8Array(16 * 1024 * 1024);
const FILE_BYTES = 1024 * 1024 * 1024;
const FILE_COUNT = 5;

function zeros(bytes: number): () => Promise<ReadableStream<Uint8Array>> {
  return async () => {
    let sent = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        const n = Math.min(ZERO_CHUNK.length, bytes - sent);
        if (n === 0) return controller.close();
        controller.enqueue(n === ZERO_CHUNK.length ? ZERO_CHUNK : ZERO_CHUNK.subarray(0, n));
        sent += n;
      },
    });
  };
}

// Keeps the small records and drops the file bytes, so 5 GB never sits in memory.
async function readRecords(stream: ReadableStream<Uint8Array>) {
  const records: Uint8Array[] = [];
  let total = 0;
  const reader = stream.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    total += r.value.length;
    if (r.value.length < 1024) records.push(r.value.slice());
  }
  const tail = new Uint8Array(records.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of records) {
    tail.set(c, at);
    at += c.length;
  }
  return { total, tail };
}

describe("zip64", () => {
  it("writes zip64 offsets and end records when the zip passes 4 GB", async () => {
    const entries: ZipEntry[] = [];
    for (let i = 0; i < FILE_COUNT; i++) entries.push({ name: `f${i}.bin`, time: Date.UTC(2026, 0, 1), open: zeros(FILE_BYTES) });
    const { total, tail } = await readRecords(zipStream(entries));
    expect(total).toBeGreaterThan(2 ** 32);

    const v = new DataView(tail.buffer);
    const end = tail.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 8, true)).toBe(0xffff);
    expect(v.getUint16(end + 10, true)).toBe(0xffff);
    expect(v.getUint32(end + 12, true)).toBe(0xffffffff);
    expect(v.getUint32(end + 16, true)).toBe(0xffffffff);

    const locator = end - 20;
    expect(v.getUint32(locator, true)).toBe(0x07064b50);
    const end64Position = Number(v.getBigUint64(locator + 8, true));
    expect(end64Position + 56 + 20 + 22).toBe(total);

    const end64 = locator - 56;
    expect(v.getUint32(end64, true)).toBe(0x06064b50);
    expect(v.getBigUint64(end64 + 32, true)).toBe(BigInt(FILE_COUNT));
    const centralSize = Number(v.getBigUint64(end64 + 40, true));
    const centralOffset = Number(v.getBigUint64(end64 + 48, true));
    expect(centralOffset + centralSize).toBe(end64Position);

    // Last entry starts past 4 GB, so it carries a zip64 offset; the first does not.
    const entrySize = 46 + "f0.bin".length + 12;
    const last = end64 - entrySize;
    expect(v.getUint32(last, true)).toBe(0x02014b50);
    expect(v.getUint32(last + 42, true)).toBe(0xffffffff);
    expect(v.getUint16(last + 30, true)).toBe(12);
    const extra = last + 46 + "f0.bin".length;
    expect(v.getUint16(extra, true)).toBe(1);
    const lastOffset = v.getBigUint64(extra + 4, true);
    expect(lastOffset).toBe(BigInt(centralOffset - (FILE_BYTES + 30 + 6 + 16)));
    expect(lastOffset).toBeGreaterThan(BigInt(2 ** 32));
  }, 300_000);
});
