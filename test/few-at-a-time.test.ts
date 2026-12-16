import { expect, it } from "vitest";
import { mapFewAtATime } from "../src/features/event-page/client/_few-at-a-time";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

it("runs at most three items at once and keeps results in item order", async () => {
  let running = 0;
  let mostRunning = 0;
  const results = await mapFewAtATime([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    running++;
    mostRunning = Math.max(mostRunning, running);
    for (let i = 0; i < 8 - n; i++) await tick();
    running--;
    return n * 10;
  });
  expect(mostRunning).toBe(3);
  expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
});

it("rejects when one item fails and starts no new items after that", async () => {
  const started: number[] = [];
  const work = mapFewAtATime([1, 2, 3, 4, 5, 6], 2, async (n) => {
    started.push(n);
    await tick();
    if (n === 1) throw new Error("fetch failed");
    await tick();
    await tick();
    return n;
  });
  await expect(work).rejects.toThrow("fetch failed");
  await tick();
  await tick();
  await tick();
  expect(started).toEqual([1, 2]);
});

it("returns an empty list for no items", async () => {
  expect(await mapFewAtATime([], 3, async () => 1)).toEqual([]);
});
