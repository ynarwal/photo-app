import { describe, expect, it } from "vitest";
import { canStartUpload, createSpeedMeter, uploadsAtOnce } from "../src/features/event-page/client/_upload-speed";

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

const MB = 1024 * 1024;

describe("photos sent straight to storage", () => {
  it("run five at a time over 3 MB/s", () => {
    expect(uploadsAtOnce(3 * MB, "direct")).toBe(3);
    expect(uploadsAtOnce(3 * MB + 1, "direct")).toBe(5);
  });

  it("run as few as before on slower or unmeasured connections", () => {
    expect(uploadsAtOnce(100 * 1024 - 1, "direct")).toBe(1);
    expect(uploadsAtOnce(MB, "direct")).toBe(2);
    expect(uploadsAtOnce(null, "direct")).toBe(2);
  });
});

it("never runs more than three at a time through the Worker", () => {
  expect(uploadsAtOnce(100 * MB, "worker")).toBe(3);
});

describe("canStartUpload", () => {
  it("doesn't count a photo that is only waiting for the server's answer", () => {
    expect(canStartUpload({ sending: 2, finishing: 0, bytesPerSecond: null, route: "direct" })).toBe(false);
    expect(canStartUpload({ sending: 1, finishing: 1, bytesPerSecond: null, route: "direct" })).toBe(true);
  });

  it("stops when too many photos are waiting for an answer", () => {
    expect(canStartUpload({ sending: 0, finishing: 4, bytesPerSecond: null, route: "direct" })).toBe(true);
    expect(canStartUpload({ sending: 0, finishing: 5, bytesPerSecond: null, route: "direct" })).toBe(false);
  });
});

describe("createSpeedMeter", () => {
  it("measures the whole connection when photos are sent side by side", () => {
    const meter = createSpeedMeter();
    const firstSpeed = meter.start(0);
    const secondSpeed = meter.start(0);
    meter.add(2 * MB);
    meter.add(2 * MB);
    expect(firstSpeed(1000)).toBe(4 * MB);
    expect(secondSpeed(2000)).toBe(2 * MB);
  });

  it("leaves out bytes sent before the photo started", () => {
    const meter = createSpeedMeter();
    meter.add(10 * MB);
    const speed = meter.start(5000);
    meter.add(MB);
    expect(speed(6000)).toBe(MB);
  });
});
