import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runEmailCatchUp, runNightly } from "../src/features/expiry/jobs";
import { deleteEvent, extendLifetime } from "../src/features/expiry/queries";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const START = Date.now();

let attempts = 0;
let delivered = 0;
let refusals = 0;

beforeEach(async () => {
  await env.DB.batch(["events", "job_runs"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  attempts = 0;
  delivered = 0;
  refusals = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    attempts++;
    if (attempts <= refusals) return new Response("busy", { status: 503 });
    delivered++;
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());

async function makeEvent(): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('host@example.com', 'Party', '2099-01-01', ?, ?, ?, 'guests_25') RETURNING id")
    .bind(crypto.randomUUID().replaceAll("-", ""), START - 70 * DAY, START + 20 * DAY)
    .first<number>("id");
  return id!;
}

async function warnedAt(id: number): Promise<number | null> {
  return (await env.DB.prepare("SELECT warned_60_at FROM events WHERE id = ?").bind(id).first<number | null>("warned_60_at")) ?? null;
}

async function catchUpEveryFiveMinutes(from: number, minutes: number): Promise<void> {
  for (let m = 5; m <= minutes; m += 5) await runEmailCatchUp(env, from + m * MINUTE);
}

describe("an expiry warning the email provider refused", () => {
  it("is sent by the next five-minute run, and never again", async () => {
    refusals = 1;
    const id = await makeEvent();
    await runNightly(env, START);
    expect(attempts).toBe(1);
    expect(await warnedAt(id)).toBeNull();
    await runEmailCatchUp(env, START + 5 * MINUTE);
    expect(delivered).toBe(1);
    expect(await warnedAt(id)).toBe(START + 5 * MINUTE);
    await catchUpEveryFiveMinutes(START + 5 * MINUTE, 120);
    await runNightly(env, START + DAY);
    await catchUpEveryFiveMinutes(START + DAY, 60);
    expect(attempts).toBe(2);
  });

  it("is tried a few times within the hour, then left for the next nightly run", async () => {
    refusals = Infinity;
    const id = await makeEvent();
    await runNightly(env, START);
    await catchUpEveryFiveMinutes(START, 60);
    const withinTheHour = attempts;
    expect(withinTheHour).toBeGreaterThan(2);
    expect(withinTheHour).toBeLessThan(6);
    await catchUpEveryFiveMinutes(START + 60 * MINUTE, 600);
    expect(attempts).toBe(withinTheHour);
    refusals = 0;
    await runNightly(env, START + DAY);
    expect(attempts).toBe(withinTheHour + 1);
    expect(await warnedAt(id)).toBe(START + DAY);
  });

  it("starts its tries again after the next nightly run", async () => {
    refusals = Infinity;
    await makeEvent();
    await runNightly(env, START);
    await catchUpEveryFiveMinutes(START, 60);
    const firstNight = attempts;
    await runNightly(env, START + DAY);
    await catchUpEveryFiveMinutes(START + DAY, 60);
    expect(attempts).toBe(2 * firstNight);
  });

  it("isn't sent once the event has been extended", async () => {
    refusals = 1;
    const id = await makeEvent();
    await runNightly(env, START);
    await extendLifetime(env, id);
    await catchUpEveryFiveMinutes(START, 60);
    expect(delivered).toBe(0);
    expect(attempts).toBe(1);
  });

  it("isn't sent once the event has been deleted", async () => {
    refusals = 1;
    const id = await makeEvent();
    await runNightly(env, START);
    await deleteEvent(env, id);
    await catchUpEveryFiveMinutes(START, 60);
    expect(delivered).toBe(0);
    expect(attempts).toBe(1);
  });

  it("doesn't hold up another event's warning while it waits", async () => {
    refusals = 1;
    await makeEvent();
    const other = await makeEvent();
    await runNightly(env, START);
    expect(await warnedAt(other)).toBe(START);
    await runEmailCatchUp(env, START + MINUTE);
    expect(attempts).toBe(2);
  });
});
