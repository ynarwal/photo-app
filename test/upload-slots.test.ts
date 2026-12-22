import { expect, it } from "vitest";
import { createUploadSlots } from "../src/features/event-page/client/_upload-slots";

it("frees a photo's slot once its files are sent, and still counts it as in flight", () => {
  const slots = createUploadSlots();
  const first = slots.take();
  slots.take();
  expect(slots.canStart("direct")).toBe(false);
  first.filesSent();
  expect(slots.canStart("direct")).toBe(true);
  expect(slots.inFlight()).toBe(2);
  first.done();
  expect(slots.inFlight()).toBe(1);
});

it("frees a slot once, however the photo ends", () => {
  const slots = createUploadSlots();
  const failed = slots.take();
  failed.done();
  failed.done();
  failed.filesSent();
  const sent = slots.take();
  sent.filesSent();
  sent.filesSent();
  expect(slots.inFlight()).toBe(1);
  sent.done();
  expect(slots.inFlight()).toBe(0);
});

it("starts more photos once the connection is measured as fast", () => {
  const slots = createUploadSlots();
  slots.take();
  slots.take();
  slots.measured(10 * 1024 * 1024);
  expect(slots.canStart("worker")).toBe(true);
  slots.take();
  expect(slots.canStart("worker")).toBe(false);
  expect(slots.canStart("direct")).toBe(true);
});
