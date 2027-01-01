import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { runDigests, runExpiry } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await env.DB.prepare("DELETE FROM digest_subscribers").run();
});

async function makeEvent(hostEmail: string, expiresAt: number): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Isolated party', '2099-01-01', ?, ?, ?, 'guests_25') RETURNING id",
  )
    .bind(hostEmail, crypto.randomUUID().replace(/-/g, ""), Date.now() - 10 * DAY, expiresAt)
    .first<{ id: number }>();
  return row!.id;
}

async function makeExpiredEventWithPhoto(hostEmail: string): Promise<number> {
  const id = await makeEvent(hostEmail, Date.now() - 1000);
  await env.PHOTOS.put(`events/${id}/photo.jpg`, "jpeg");
  return id;
}

async function addDueSubscriber(eventId: number, email: string, token = crypto.randomUUID().replace(/-/g, "")): Promise<void> {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, guest_id, token, created_at, last_sent_at) VALUES (?, ?, NULL, ?, ?, ?)")
    .bind(eventId, email, token, Date.now() - 2 * DAY, Date.now() - 2 * DAY)
    .run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, guest_id) VALUES (?, ?, 'Ann', 'image/jpeg', ?, 'someone-else')")
    .bind(crypto.randomUUID(), eventId, Date.now() - DAY)
    .run();
}

// The real bindings, except that deleting this event's photo files throws.
function envWhereDeleteFails(eventId: number): Env {
  const photos = {
    list: (options?: R2ListOptions) => env.PHOTOS.list(options),
    delete: async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      if (list.some((key) => key.startsWith(`events/${eventId}/`))) throw new Error("R2 is down");
      await env.PHOTOS.delete(keys);
    },
  } as unknown as R2Bucket;
  return { ...env, PHOTOS: photos };
}

// The real bindings, except that deleting from this table throws.
function envWhereCleanupFails(table: string): Env {
  const db = new Proxy(env.DB, {
    get: (target, name) => {
      if (name !== "prepare") return Reflect.get(target, name).bind(target);
      return (sql: string) => {
        if (sql.startsWith(`DELETE FROM ${table}`)) throw new Error("D1 is busy");
        return target.prepare(sql);
      };
    },
  });
  return { ...env, DB: db };
}

async function runScheduled(jobEnv: Env): Promise<void> {
  const controller = { cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController;
  await worker.scheduled(controller, jobEnv);
}

const eventExists = async (id: number) => (await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(id).first()) !== null;

function recipients(fetchSpy: { mock: { calls: unknown[][] } }): string[] {
  return fetchSpy.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)).to);
}

function logged(errorSpy: { mock: { calls: unknown[][] } }): string {
  return errorSpy.mock.calls.map((call) => call.join(" ")).join("\n");
}

describe("nightly jobs when one event fails", () => {
  it("delete the other expired events, then throw", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = await makeExpiredEventWithPhoto("broken-host@example.com");
    const fine = await makeExpiredEventWithPhoto("fine-host@example.com");

    await expect(runExpiry(envWhereDeleteFails(broken))).rejects.toThrow("expiry: 1 failed");

    expect(await eventExists(broken)).toBe(true);
    expect(await eventExists(fine)).toBe(false);
    expect(logged(errors)).toContain("R2 is down");
  });

  it("warn about events that expire soon when clearing old sign-ins fails, then throw", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
    const soon = await makeEvent("soon-host@example.com", Date.now() + 9 * DAY);

    await expect(runExpiry(envWhereCleanupFails("sessions"))).rejects.toThrow("expiry: 1 failed");

    expect(recipients(fetchSpy)).toContain("soon-host@example.com");
    const warned = await env.DB.prepare("SELECT warned_80_at FROM events WHERE id = ?").bind(soon).first("warned_80_at");
    expect(warned).not.toBeNull();
    expect(logged(errors)).toContain("nightly old access cleanup item failed: D1 is busy");
  });

  it("send the other digests when one email fetch throws, then throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = await makeEvent("digest-host-1@example.com", Date.now() + 60 * DAY);
    const second = await makeEvent("digest-host-2@example.com", Date.now() + 60 * DAY);
    await addDueSubscriber(first, "throws@example.com");
    await addDueSubscriber(second, "gets-it@example.com");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const to = JSON.parse(String((init as RequestInit).body)).to;
      if (to === "throws@example.com") throw new Error("email is down");
      return new Response("{}");
    });

    await expect(runDigests(env, Date.now())).rejects.toThrow("digests: 1 failed");

    expect(recipients(fetchSpy)).toEqual(["throws@example.com", "gets-it@example.com"]);
    const sent = await env.DB.prepare("SELECT email FROM digest_subscribers WHERE last_sent_at > ?").bind(Date.now() - DAY).all<{ email: string }>();
    expect(sent.results.map((r) => r.email)).toEqual(["gets-it@example.com"]);
  });

  it("still delete the second expired event and send due digests from scheduled, and end in an error", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const broken = await makeExpiredEventWithPhoto("first-expired@example.com");
    const fine = await makeExpiredEventWithPhoto("second-expired@example.com");
    const live = await makeEvent("live-host@example.com", Date.now() + 60 * DAY);
    const token = "secret".repeat(5) + "ab";
    await addDueSubscriber(live, "digest-guest@example.com", token);

    await expect(runScheduled(envWhereDeleteFails(broken))).rejects.toThrow("nightly jobs failed: expiry");

    expect(await eventExists(broken)).toBe(true);
    expect(await eventExists(fine)).toBe(false);
    expect(recipients(fetchSpy)).toEqual(["digest-guest@example.com"]);
    const log = logged(errors);
    expect(log).toContain("nightly expiry deletion item failed: R2 is down");
    expect(log).not.toContain("@example.com");
    expect(log).not.toContain(token);
    expect(log).not.toContain(`events/${broken}/`);
  });
});
