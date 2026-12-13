import { describe, expect, it } from "vitest";
import { crc32 } from "../src/zip";

function slowCrc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function patterned(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 3) * 7) & 0xff);
}

describe("crc32", () => {
  it("matches known values", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(crc32(0, new Uint8Array(0))).toBe(0);
    expect(crc32(0, text("a"))).toBe(0xe8b7be43);
    expect(crc32(0, text("123456789"))).toBe(0xcbf43926);
    expect(crc32(0, text("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
  });

  it("matches a byte-at-a-time reference for every length around the 8-byte step", () => {
    for (let length = 0; length < 40; length++) {
      const data = patterned(length);
      expect(crc32(0, data)).toBe(slowCrc32(data));
    }
  });

  it("gives the same result when data arrives in uneven chunks", () => {
    const data = patterned(1000);
    const first = crc32(0, data.subarray(0, 3));
    const second = crc32(first, data.subarray(3, 500));
    expect(crc32(second, data.subarray(500))).toBe(slowCrc32(data));
  });

  it("checksums 50 MB quickly", () => {
    const data = patterned(50 * 1024 * 1024);
    const start = performance.now();
    crc32(0, data);
    expect(performance.now() - start).toBeLessThan(2000);
  }, 20000);
});
