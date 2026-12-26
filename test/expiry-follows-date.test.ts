import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { expiryForNewDatesSql, type Plan } from "../src/core/event";
import { hashToken } from "../src/core/host-session";

const HOST = "follows-date@example.com";
const SESSION = "follows-date-session";
const DAY = 24 * 60 * 60 * 1000;

type Moved = { plan: Plan; created: number; expires: number | null; extended?: number; date: string; endDate?: string };

describe("when an event should expire once its dates change", () => {
  const NOW = Date.parse("2026-06-10T15:00:00Z");
  const TODAY = "2026-06-10";
  const daysAgo = (days: number) => NOW - days * DAY;
  const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

  const movedExpiry = ({ plan, created, expires, extended = 0, date, endDate }: Moved) =>
    env.DB.prepare(`SELECT ${expiryForNewDatesSql("?")} AS expiry FROM (SELECT ? AS plan, ? AS created_at, ? AS expires_at, ? AS extended, ? AS event_date, ? AS end_date)`)
      .bind(NOW, plan, created, expires, extended, date, endDate ?? null)
      .first<number>("expiry");

  const farAhead = daysAfter("2028-06-01", 30);
  const farAheadPaid = daysAfter("2028-06-01", 90);

  it.each<[string, Moved, number]>([
    ["a free event dated two years ahead, changed to today, 30 days from now", { plan: "free", created: daysAgo(5), expires: farAhead, date: TODAY }, NOW + 30 * DAY],
    ["a paid event dated two years ahead, changed to today, 90 days from now", { plan: "guests_25", created: daysAgo(5), expires: farAheadPaid, date: TODAY }, NOW + 90 * DAY],
    ["a free event changed to a past date 30 days from now", { plan: "free", created: daysAgo(60), expires: farAhead, date: "2026-04-15" }, NOW + 30 * DAY],
    ["a paid event changed to a past date 90 days from now", { plan: "guests_100", created: daysAgo(200), expires: farAheadPaid, date: "2025-12-01" }, NOW + 90 * DAY],
    ["an event from before pricing changed to a past date 30 days from now", { plan: "before_pricing", created: daysAgo(200), expires: farAhead, date: "2025-12-01" }, NOW + 30 * DAY],
    ["an older free event, given 90 days when it was made, where it was", { plan: "free", created: daysAgo(60), expires: daysAgo(60) + 90 * DAY, date: "2026-04-15" }, daysAgo(60) + 90 * DAY],
    ["an event with only 5 days left where it was", { plan: "free", created: daysAgo(40), expires: NOW + 5 * DAY, date: "2026-05-14" }, NOW + 5 * DAY],
    ["an event with no stored expiry 90 days after it was made", { plan: "free", created: daysAgo(80), expires: null, date: "2026-03-20" }, daysAgo(80) + 90 * DAY],
    ["an event moved sooner by its new date", { plan: "free", created: daysAgo(5), expires: farAhead, date: "2026-08-01" }, daysAfter("2026-08-01", 30)],
    ["an event moved later by its new date", { plan: "guests_25", created: daysAgo(5), expires: daysAfter("2026-07-01", 90), date: "2027-02-01" }, daysAfter("2027-02-01", 90)],
    ["an event over several days by its last day", { plan: "free", created: daysAgo(5), expires: farAhead, date: "2026-08-01", endDate: "2026-08-06" }, daysAfter("2026-08-06", 30)],
    ["an extended event with its extra 30 days", { plan: "guests_25", created: daysAgo(5), expires: farAheadPaid + 30 * DAY, extended: 1, date: "2026-08-01" }, daysAfter("2026-08-01", 120)],
    ["an extended event changed to today with its extra 30 days", { plan: "guests_25", created: daysAgo(5), expires: farAheadPaid + 30 * DAY, extended: 1, date: TODAY }, daysAfter(TODAY, 120)],
    ["a date over two years after the event was made from when it was made", { plan: "guests_25", created: NOW, expires: NOW + 100 * DAY, date: "2028-06-11" }, NOW + 90 * DAY],
  ])("keeps %s", async (_, event, expected) => {
    expect(await movedExpiry(event)).toBe(expected);
  });
});

describe("changing an event's date", () => {
  beforeAll(async () => {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(SESSION), HOST, Date.now() + DAY).run();
  });

  const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
  const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

  async function insertEvent({ plan, created, expires, extended = 0, date, endDate }: Moved): Promise<number> {
    const id = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, end_date, share_token, created_at, expires_at, plan, extended, warned_60_at, warned_80_at) VALUES (?, 'Party', ?, ?, ?, ?, ?, ?, ?, 1, 1) RETURNING id",
    )
      .bind(HOST, date, endDate ?? null, crypto.randomUUID().replace(/-/g, ""), created, expires, plan, extended)
      .first<number>("id");
    return id!;
  }

  async function saveDetails(id: number, fields: Record<string, string>): Promise<void> {
    const response = await exports.default.fetch(`https://example.com/host/events/${id}/details`, {
      method: "POST",
      headers: { cookie: `session=${SESSION}` },
      body: new URLSearchParams({ name: "Party", ...fields }),
      redirect: "manual",
    });
    expect(response.status).toBe(303);
  }

  type Stored = { expires_at: number; warned_60_at: number | null; warned_80_at: number | null };
  const stored = async (id: number) => (await env.DB.prepare("SELECT expires_at, warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first<Stored>())!;

  it.each<[Plan, number]>([["free", 30], ["guests_25", 90]])("brings a %s event dated far ahead back to %i days from today, and warns the host again", async (plan, days) => {
    const farAhead = dayFromNow(700);
    const id = await insertEvent({ plan, created: Date.now() - 5 * DAY, expires: daysAfter(farAhead, days), date: farAhead });
    const before = Date.now();
    await saveDetails(id, { date: dayFromNow(0) });
    const { expires_at, ...warnings } = await stored(id);
    expect(expires_at).toBeGreaterThanOrEqual(before + days * DAY);
    expect(expires_at).toBeLessThanOrEqual(Date.now() + days * DAY);
    expect(warnings).toEqual({ warned_60_at: null, warned_80_at: null });
  });

  it("leaves the expiry and the warnings alone when only the name changes", async () => {
    const [date, endDate] = [dayFromNow(10), dayFromNow(12)];
    const expires = Date.now() + 365 * DAY;
    const oneDay = await insertEvent({ plan: "guests_25", created: Date.now(), expires, date });
    const severalDays = await insertEvent({ plan: "guests_25", created: Date.now(), expires, date, endDate });
    await saveDetails(oneDay, { name: "Renamed", date });
    await saveDetails(severalDays, { name: "Renamed", date, end_date: endDate });
    for (const id of [oneDay, severalDays]) expect(await stored(id)).toEqual({ expires_at: expires, warned_60_at: 1, warned_80_at: 1 });
  });

  it("follows the last day when only that changes", async () => {
    const [date, endDate, newEnd] = [dayFromNow(100), dayFromNow(110), dayFromNow(105)];
    const id = await insertEvent({ plan: "guests_25", created: Date.now(), expires: daysAfter(endDate, 90), date, endDate });
    await saveDetails(id, { date, end_date: newEnd });
    expect((await stored(id)).expires_at).toBe(daysAfter(newEnd, 90));
  });

  it("doesn't warn the host again when a new date leaves the expiry where it was", async () => {
    const created = Date.now() - 62 * DAY;
    const id = await insertEvent({ plan: "free", created, expires: created + 90 * DAY, date: dayFromNow(-61) });
    await saveDetails(id, { date: dayFromNow(-60) });
    expect(await stored(id)).toEqual({ expires_at: created + 90 * DAY, warned_60_at: 1, warned_80_at: 1 });
  });

  it("never adds time to an old event, however often its date changes", async () => {
    const created = Date.now() - 60 * DAY;
    const expires = Date.now() + 10 * DAY;
    const id = await insertEvent({ plan: "free", created, expires, date: dayFromNow(-50) });
    for (const days of [-40, -55, -45, -50, -30]) {
      await saveDetails(id, { date: dayFromNow(days) });
      expect((await stored(id)).expires_at, `${days} days`).toBe(expires);
    }
  });

  it("ends where the last date puts it after any number of changes", async () => {
    const id = await insertEvent({ plan: "free", created: Date.now(), expires: daysAfter(dayFromNow(10), 30), date: dayFromNow(10) });
    for (const days of [600, 20, 300, 5, 700, 40]) {
      await saveDetails(id, { date: dayFromNow(days) });
      expect((await stored(id)).expires_at, `${days} days`).toBe(daysAfter(dayFromNow(days), 30));
    }
  });
});
