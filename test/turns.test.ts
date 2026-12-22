import { expect, it } from "vitest";
import { createTurns } from "../src/features/event-page/client/_turns";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function heldJobs(count: number) {
  const started: number[] = [];
  const finish: (() => void)[] = [];
  const jobs = Array.from({ length: count }, (_, i) => () => {
    started.push(i);
    return new Promise<number>((resolve) => {
      finish[i] = () => resolve(i);
    });
  });
  return { started, finish, jobs };
}

it("runs only so many jobs at a time, and the rest in order", async () => {
  const takeTurn = createTurns(3);
  const { started, finish, jobs } = heldJobs(5);
  const results = jobs.map((job) => takeTurn(job));
  await settle();
  expect(started).toEqual([0, 1, 2]);
  finish[1]!();
  await settle();
  expect(started).toEqual([0, 1, 2, 3]);
  finish[0]!();
  await settle();
  for (const i of [2, 3, 4]) finish[i]!();
  expect(await Promise.all(results)).toEqual([0, 1, 2, 3, 4]);
});

it("gives the turn away when a job fails", async () => {
  const takeTurn = createTurns(1);
  const failing = takeTurn(() => Promise.reject(new Error("dropped")));
  const next = takeTurn(async () => "sent");
  await expect(failing).rejects.toThrow("dropped");
  expect(await next).toBe("sent");
  expect(await takeTurn(async () => "sent later")).toBe("sent later");
});
