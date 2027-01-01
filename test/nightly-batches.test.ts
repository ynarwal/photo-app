import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { EMAILS_PER_RUN } from "../src/features/expiry/queries";

const DAY = 24 * 60 * 60 * 1000;
const BACKLOG = EMAILS_PER_RUN + 5;

type Mail = { to: string; subject: string };

let sent: Mail[] = [];

beforeEach(async () => {
  await env.DB.batch(["digest_subscribers", "photos", "events", "job_runs"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  sent = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    sent.push({ to: body.to, subject: body.subject });
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());

async function runJob(cron: string): Promise<void> {
  const controller = { cron, scheduledTime: Date.now(), noRetry() {} } as unknown as ScheduledController;
  await worker.scheduled(controller, env);
}

const nightly = () => runJob("0 3 * * *");
const fiveMinutes = () => runJob("*/5 * * * *");

function dateString(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

async function makeEvent(host: string, { date = "2099-01-01", createdAt = Date.now() - 10 * DAY, expiresAt = Date.now() + 60 * DAY } = {}): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', ?, ?, ?, ?, 'guests_25') RETURNING id")
    .bind(host, date, crypto.randomUUID().replaceAll("-", ""), createdAt, expiresAt)
    .first<number>("id");
  return id!;
}

async function addPhoto(eventId: number, { starred = false } = {}): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'someone-else', 'image/jpeg', ?, ?)")
    .bind(crypto.randomUUID(), eventId, Date.now() - DAY, starred ? Date.now() - DAY : null)
    .run();
}

async function subscribe(eventId: number, email: string, lastSentAt: number): Promise<void> {
  await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, ?, ?)")
    .bind(eventId, email, crypto.randomUUID().replaceAll("-", ""), lastSentAt, lastSentAt)
    .run();
}

function count(subject: RegExp): number {
  return sent.filter((mail) => subject.test(mail.subject)).length;
}

// The nightly run sends a capped batch, the next five-minute run sends the rest, and the one after that sends nothing.
async function expectBatches(subject: RegExp): Promise<void> {
  await nightly();
  expect(count(subject)).toBe(EMAILS_PER_RUN);
  await fiveMinutes();
  expect(count(subject)).toBe(BACKLOG);
  await fiveMinutes();
  expect(count(subject)).toBe(BACKLOG);
  expect(new Set(sent.map((mail) => mail.to)).size).toBe(sent.length);
}

describe("the nightly emails", () => {
  it("send expiry warnings in capped batches", async () => {
    for (let i = 0; i < BACKLOG; i++) await makeEvent(`host${i}@example.com`, { expiresAt: Date.now() + 20 * DAY });
    await expectBatches(/^Deleted on/);
  });

  it("send digests in capped batches", async () => {
    const event = await makeEvent("host@example.com");
    await addPhoto(event);
    for (let i = 0; i < BACKLOG; i++) await subscribe(event, `guest${i}@example.com`, Date.now() - 2 * DAY);
    await expectBatches(/added to Party$/);
  });

  it("send recaps in capped batches", async () => {
    const event = await makeEvent("host@example.com", { date: dateString(Date.now() - 5 * DAY), createdAt: Date.now() - DAY });
    await addPhoto(event, { starred: true });
    for (let i = 0; i < BACKLOG; i++) await subscribe(event, `guest${i}@example.com`, Date.now());
    await expectBatches(/^Highlights from/);
  });

  it("send host summaries in capped batches", async () => {
    for (let i = 0; i < BACKLOG; i++) {
      const event = await makeEvent(`host${i}@example.com`, { date: dateString(Date.now() - 3 * DAY), createdAt: Date.now() - 10 * DAY });
      await addPhoto(event);
    }
    await expectBatches(/ at Party$/);
  });

  it("never send the same email twice when two runs overlap", async () => {
    const event = await makeEvent("host@example.com");
    await addPhoto(event);
    for (let i = 0; i < BACKLOG; i++) await subscribe(event, `guest${i}@example.com`, Date.now() - 2 * DAY);
    await nightly();
    await Promise.all([fiveMinutes(), fiveMinutes(), fiveMinutes()]);
    expect(sent.map((mail) => mail.to).sort()).toEqual(Array.from({ length: BACKLOG }, (_, i) => `guest${i}@example.com`).sort());
  });

  it("leave a warning that fell due after the nightly run for the next night", async () => {
    await nightly();
    await env.DB.prepare("UPDATE job_runs SET finished_at = ? WHERE name = 'nightly cleanup'").bind(Date.now() - 60 * 60 * 1000).run();
    await makeEvent("host@example.com", { expiresAt: Date.now() + 30 * DAY - 30 * 60 * 1000 });
    await fiveMinutes();
    expect(count(/^Deleted on/)).toBe(0);
    await nightly();
    expect(count(/^Deleted on/)).toBe(1);
  });

  it("wait for the first nightly run before the five-minute job sends any", async () => {
    await makeEvent("host@example.com", { expiresAt: Date.now() + 20 * DAY });
    await fiveMinutes();
    expect(count(/^Deleted on/)).toBe(0);
  });
});
