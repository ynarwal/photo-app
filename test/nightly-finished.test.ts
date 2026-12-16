import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

afterEach(() => vi.restoreAllMocks());

async function runScheduled(jobEnv: Env): Promise<void> {
  const controller = { cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController;
  await worker.scheduled(controller, jobEnv);
}

async function healthFinishedAt(): Promise<number | null> {
  const response = await exports.default.fetch("https://example.com/health");
  const body = await response.json<{ nightly_finished_at: number | null }>();
  return body.nightly_finished_at;
}

async function setFinishedAt(time: number): Promise<void> {
  await env.DB.prepare("UPDATE job_runs SET finished_at = ? WHERE name = 'nightly'").bind(time).run();
}

describe("when the nightly jobs last finished", () => {
  it("starts at the time the migration ran", async () => {
    const finishedAt = await healthFinishedAt();

    expect(finishedAt).toBeGreaterThan(Date.now() - 60 * 60 * 1000);
    expect(finishedAt).toBeLessThanOrEqual(Date.now());
  });

  it("records the finish time of a run that succeeds and shows it on /health", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    await setFinishedAt(1000);
    const before = Date.now();

    await runScheduled(env);

    expect(await healthFinishedAt()).toBeGreaterThanOrEqual(before);
    expect(await healthFinishedAt()).toBeLessThanOrEqual(Date.now());
  });

  it("leaves the time unchanged when a run throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await setFinishedAt(1000);
    const brokenDb = {
      prepare: () => {
        throw new Error("D1 is down");
      },
      batch: () => Promise.reject(new Error("D1 is down")),
    } as unknown as D1Database;

    await expect(runScheduled({ ...env, DB: brokenDb })).rejects.toThrow("nightly jobs failed");

    expect(await healthFinishedAt()).toBe(1000);
  });
});
