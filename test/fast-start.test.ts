import { expect, it } from "vitest";
import { isFastStart } from "../src/features/event-page/client/_fast-start";

function box(name: string, bodyBytes: number, hasLongSize = false): Uint8Array {
  const header = hasLongSize ? 16 : 8;
  const bytes = new Uint8Array(header + bodyBytes);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, hasLongSize ? 1 : bytes.length);
  bytes.set(new TextEncoder().encode(name), 4);
  if (hasLongSize) view.setBigUint64(8, BigInt(bytes.length));
  return bytes;
}

it("is true only when the index comes before the pictures and sound", async () => {
  expect(await isFastStart(new Blob([box("ftyp", 12), box("moov", 40), box("mdat", 900)]))).toBe(true);
  expect(await isFastStart(new Blob([box("ftyp", 12), box("wide", 0), box("mdat", 900), box("moov", 40)]))).toBe(false);
  expect(await isFastStart(new Blob([box("ftyp", 12), box("free", 30, true), box("moov", 40)]))).toBe(true);
});

it("is false for a file that isn't laid out in boxes", async () => {
  expect(await isFastStart(new Blob([new Uint8Array(64)]))).toBe(false);
  expect(await isFastStart(new Blob([box("ftyp", 12)]))).toBe(false);
  expect(await isFastStart(new Blob([]))).toBe(false);
});
