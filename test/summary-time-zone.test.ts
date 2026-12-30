import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runHostSummaries } from "../src/index";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const at = (iso: string) => Date.parse(iso);

let sent: { to: string; at: number }[];
let clock = 0;
beforeEach(() => {
  sent = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push({ to: (JSON.parse(String(init!.body)) as { to: string }).to, at: clock });
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());

async function makeEvent(opts: { date: string; endDate?: string; timeZone: string | null; createdAt?: number }): Promise<string> {
  const host = `${crypto.randomUUID()}@example.com`;
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, end_date, share_token, created_at, expires_at, time_zone) VALUES (?, 'Party', ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, opts.date, opts.endDate ?? null, crypto.randomUUID(), opts.createdAt ?? at(opts.date) - 30 * DAY, at(opts.date) + 60 * DAY, opts.timeZone)
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?)")
    .bind(crypto.randomUUID(), row!.id, at(opts.date))
    .run();
  return host;
}

// The nightly job at 03:00 UTC and the five-minute job, which sends only what was due by the last nightly run unless it is timed to the host's morning.
async function runJobs(from: number, to: number): Promise<void> {
  for (clock = from; clock <= to; clock += 5 * MINUTE) {
    const lastNightly = Math.floor((clock - 3 * 60 * MINUTE) / DAY) * DAY + 3 * 60 * MINUTE;
    await runHostSummaries(env, clock, lastNightly);
  }
}

const sentTo = (host: string) => sent.filter((mail) => mail.to === host).map((mail) => new Date(mail.at).toISOString());

describe("the host summary, timed to the host's own morning", () => {
  it("reaches a host in London on Sunday at 08:00 after a Saturday event, not on Monday", async () => {
    const host = await makeEvent({ date: "2026-06-06", timeZone: "Europe/London" });
    await runJobs(at("2026-06-06T00:00:00Z"), at("2026-06-09T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-07T07:00:00.000Z"]);
  });

  it("uses London's winter time in December", async () => {
    const host = await makeEvent({ date: "2026-12-05", timeZone: "Europe/London" });
    await runJobs(at("2026-12-06T06:00:00Z"), at("2026-12-07T06:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-12-06T08:00:00.000Z"]);
  });

  it("reaches a host in Sydney on Monday morning after a Friday to Sunday event", async () => {
    const host = await makeEvent({ date: "2026-06-05", endDate: "2026-06-07", timeZone: "Australia/Sydney" });
    await runJobs(at("2026-06-05T00:00:00Z"), at("2026-06-09T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-07T22:00:00.000Z"]);
  });

  it("reaches a host in Los Angeles on the morning after, never on the last day there", async () => {
    const host = await makeEvent({ date: "2026-06-06", timeZone: "America/Los_Angeles" });
    await runJobs(at("2026-06-06T00:00:00Z"), at("2026-06-09T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-07T15:00:00.000Z"]);
  });

  it("goes out at today's time when no time zone was saved", async () => {
    const host = await makeEvent({ date: "2026-06-06", timeZone: null });
    await runJobs(at("2026-06-06T00:00:00Z"), at("2026-06-10T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-08T03:00:00.000Z"]);
  });

  it("goes out at today's time when the event was made after that morning", async () => {
    const host = await makeEvent({ date: "2026-06-06", timeZone: "Europe/London", createdAt: at("2026-06-07T09:00:00Z") });
    await runJobs(at("2026-06-07T09:00:00Z"), at("2026-06-10T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-08T03:00:00.000Z"]);
  });

  it("goes out at today's time when the saved time zone is unknown", async () => {
    const host = await makeEvent({ date: "2026-06-06", timeZone: "Mars/Olympus_Mons" });
    await runJobs(at("2026-06-06T00:00:00Z"), at("2026-06-10T00:00:00Z"));
    expect(sentTo(host)).toEqual(["2026-06-08T03:00:00.000Z"]);
  });
});
