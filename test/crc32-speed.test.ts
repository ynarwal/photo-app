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
