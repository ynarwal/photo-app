import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { untilSilent, withinTime } from "../src/features/event-page/client/_within-time";

const LIMIT_MS = 10_000;
const PENDING = "still waiting";
const never = () => new Promise<string>(() => {});
const after = (ms: number) => new Promise<string>((resolve) => setTimeout(() => resolve("done"), ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function resultAfter(ms: number, work: Promise<string>): Promise<string> {
  let result = PENDING;
  void work.then(
    (value) => { result = value; },
    (err: Error) => { result = err.message; },
  );
  await vi.advanceTimersByTimeAsync(ms);
  return result;
}

it("gives up on work that never answers, but not before its time is up", async () => {
  const work = withinTime(never(), LIMIT_MS, "no answer");
  expect(await resultAfter(LIMIT_MS - 1, work)).toBe(PENDING);
  expect(await resultAfter(1, work)).toBe("no answer");
});

it("keeps an answer that takes a few seconds, and leaves no timer behind", async () => {
  expect(await resultAfter(5000, withinTime(after(5000), LIMIT_MS, "no answer"))).toBe("done");
  expect(vi.getTimerCount()).toBe(0);
});

it("stops a worker that goes silent once, and later photos don't wait for it", async () => {
  const send = vi.fn(never);
  const stop = vi.fn();
  const prepare = untilSilent(send, LIMIT_MS, stop);
  expect(await resultAfter(LIMIT_MS, prepare())).toBe("went silent");
  expect(await resultAfter(0, prepare())).toBe("went silent");
  expect(send).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
});

it("keeps using a worker after it fails on one photo or stays idle", async () => {
  const stop = vi.fn();
  const send = vi.fn(() => after(1000)).mockRejectedValueOnce(new Error("bad photo"));
  const prepare = untilSilent(send, LIMIT_MS, stop);
  expect(await resultAfter(0, prepare())).toBe("bad photo");
  await vi.advanceTimersByTimeAsync(LIMIT_MS * 10);
  expect(await resultAfter(1000, prepare())).toBe("done");
  expect(stop).not.toHaveBeenCalled();
});
