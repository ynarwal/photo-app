import { expect, it } from "vitest";
import { crc32 } from "../src/core/zip";

function patterned(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 3) * 7) & 0xff);
}

it("crc32 checksums 50 MB quickly", () => {
  const data = patterned(50 * 1024 * 1024);
  const start = performance.now();
  crc32(0, data);
  expect(performance.now() - start).toBeLessThan(2000);
}, 20000);

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function plainCrc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}

function fastestOfFive(work: () => void): number {
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    work();
    return performance.now() - start;
  });
  return Math.min(...times);
}

// Compared with a plain loop on the same machine, so a slow runner can't fail it.
it("is far faster than JavaScript, so a 5,000-photo download stays well inside the CPU limit", () => {
  const data = patterned(50 * 1024 * 1024);
  expect(crc32(0, data)).toBe(plainCrc32(data));
  expect(fastestOfFive(() => crc32(0, data)) * 10).toBeLessThan(fastestOfFive(() => plainCrc32(data)));
}, 20000);
