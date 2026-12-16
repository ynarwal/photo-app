import { expect, it } from "vitest";
import { uploadsAtOnce } from "../src/features/event-page/client/_upload-speed";

it("runs one upload at a time under 100 KB/s", () => {
  expect(uploadsAtOnce(0)).toBe(1);
  expect(uploadsAtOnce(100 * 1024 - 1)).toBe(1);
});

it("runs two at a time between 100 KB/s and 1 MB/s, or when the speed is unknown", () => {
  expect(uploadsAtOnce(100 * 1024)).toBe(2);
  expect(uploadsAtOnce(1024 * 1024)).toBe(2);
  expect(uploadsAtOnce(null)).toBe(2);
});

it("runs three at a time over 1 MB/s", () => {
  expect(uploadsAtOnce(1024 * 1024 + 1)).toBe(3);
});
