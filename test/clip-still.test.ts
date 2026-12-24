import { expect, it, vi } from "vitest";
import { brightness, pickStill, pickStillInTime, stillTimes } from "../src/features/event-page/client/_clip-still";

it("looks a little way in first, and stays inside a very short video", () => {
  expect(stillTimes(20)).toEqual([1, 10, 15, 0]);
  expect(stillTimes(0.4)).toEqual([0.1, 0.2, expect.closeTo(0.3), 0]);
});

it("measures how light a picture is", () => {
  expect(brightness([0, 0, 0, 255, 255, 255, 255, 255])).toBeCloseTo(127.5);
  expect(brightness([])).toBe(0);
});

it("skips a black opening for the first frame that shows something", async () => {
  const light: Record<number, number> = { 1: 0, 10: 90, 15: 200 };
  const seen: number[] = [];
  const frameAt = async (time: number) => {
    seen.push(time);
    return time;
  };
  expect(await pickStill([1, 10, 15], frameAt, (time) => light[time] ?? 0)).toBe(10);
  expect(seen).toEqual([1, 10]);
});

it("takes the lightest frame of a dark video, and skips frames it can't read", async () => {
  const light: Record<number, number> = { 1: 3, 10: 9, 15: 5 };
  const frameAt = async (time: number) => {
    if (time === 2) throw new Error("no frame");
    return time === 3 ? null : time;
  };
  expect(await pickStill([1, 2, 3, 10, 15], frameAt, (time) => light[time] ?? 0)).toBe(10);
  expect(await pickStill([2, 3], frameAt, () => 0)).toBeNull();
});

it("gives up after four seconds on a phone that never gives a picture", async () => {
  vi.useFakeTimers();
  try {
    const search = pickStillInTime([1, 2], () => new Promise<number>(() => {}), () => 90);
    let answer: number | null | undefined;
    void search.then((frame) => (answer = frame));
    await vi.advanceTimersByTimeAsync(3900);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(answer).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("takes the picture as usual when it comes in time", async () => {
  expect(await pickStillInTime([1, 2], async (time) => time, () => 90)).toBe(1);
});
