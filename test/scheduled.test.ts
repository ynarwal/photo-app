import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());

async function runNightlyJobs(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  const ctx = { waitUntil: (job: Promise<unknown>) => jobs.push(job), passThroughOnException() {} } as unknown as ExecutionContext;
  const controller = { cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController;
  await worker.scheduled(controller, env, ctx);
  await Promise.all(jobs);
}

async function makeEvent(hostEmail: string, expiresAt: number) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, 'Nightly party', '2099-01-01', ?, ?, ?) RETURNING id",
  )
    .bind(hostEmail, crypto.randomUUID().replace(/-/g, ""), Date.now() - 10 * DAY, expiresAt)
    .first<{ id: number }>();
  return row!.id;
}

async function addDueSubscriber(eventId: number, email: string) {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, ?, NULL, ?, ?, ?)")
    .bind(eventId, email, crypto.randomUUID().replace(/-/g, ""), Date.now() - 2 * DAY, Date.now() - 2 * DAY)
    .run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, 'someone-else')")
    .bind(crypto.randomUUID(), eventId, Date.now() - DAY)
    .run();
}

function recipients(fetchSpy: { mock: { calls: unknown[][] } }): string[] {
  return fetchSpy.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)).to);
}

describe("the nightly jobs", () => {
  it("delete expired events before sending digests, so a deleted event's guests get no email", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const expired = await makeEvent("expired-host@example.com", Date.now() - 1000);
    await addDueSubscriber(expired, "expired-guest@example.com");
    const live = await makeEvent("live-host@example.com", Date.now() + 60 * DAY);
    await addDueSubscriber(live, "live-guest@example.com");

    await runNightlyJobs();

    expect(await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(expired).first()).toBeNull();
    expect(recipients(fetchSpy)).toEqual(["live-guest@example.com"]);
  });

  it("stop at the first job that throws, so the digests wait for the next night", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("email is down"));
    await makeEvent("warned-host@example.com", Date.now() + 5 * DAY);
    const live = await makeEvent("quiet-host@example.com", Date.now() + 60 * DAY);
    await addDueSubscriber(live, "waiting-guest@example.com");

    await expect(runNightlyJobs()).rejects.toThrow("email is down");

    expect(recipients(fetchSpy)).toEqual(["warned-host@example.com"]);
  });
});
