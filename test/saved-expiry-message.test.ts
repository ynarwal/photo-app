import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { formatEventDate } from "../src/core/html";
import { SAID_PARAM } from "../src/core/host-pages";

const HOST = "saved-expiry@example.com";
const SESSION = "saved-expiry-session";
const DAY = 24 * 60 * 60 * 1000;

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(SESSION), HOST, Date.now() + DAY).run();
});

async function insertEvent(date: string, created: number, expires: number): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', ?, ?, ?, ?, 'free') RETURNING id")
    .bind(HOST, date, crypto.randomUUID().replace(/-/g, ""), created, expires)
    .first<number>("id");
  return id!;
}

async function save(id: number, fields: Record<string, string>, from?: string): Promise<{ location: URL; cookie: string | null }> {
  const query = from === undefined ? "" : `?from=${from}`;
  const response = await exports.default.fetch(`https://example.com/host/events/${id}/details${query}`, {
    method: "POST",
    headers: { cookie: `session=${SESSION}` },
    body: new URLSearchParams({ name: "Party", ...fields }),
    redirect: "manual",
  });
  expect(response.status).toBe(303);
  return { location: new URL(response.headers.get("location")!, "https://example.com"), cookie: response.headers.get("set-cookie") };
}

const storedExpiry = async (id: number) => (await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<number>("expires_at"))!;

describe("the message after saving an event's name and date", () => {
  it("gives the new expiry date, as stored, when a free event's date moves later", async () => {
    const date = dayFromNow(10);
    const id = await insertEvent(date, Date.now(), daysAfter(date, 30));
    const { location, cookie } = await save(id, { date: dayFromNow(40) });
    const keptUntil = formatEventDate(new Date(await storedExpiry(id)).toISOString().slice(0, 10));
    expect(await storedExpiry(id)).toBe(daysAfter(dayFromNow(40), 30));
    expect(location.pathname).toBe(`/host/events/${id}`);
    expect(location.searchParams.get(SAID_PARAM)).toBe(`Saved. Photos are now kept until ${keptUntil}.`);
    expect(cookie).toContain("host_saved=details");
  });

  it("gives it to Edit event too, which says it in place", async () => {
    const date = dayFromNow(10);
    const id = await insertEvent(date, Date.now(), daysAfter(date, 30));
    const { location, cookie } = await save(id, { date: dayFromNow(20) }, "edit");
    expect(location.pathname).toBe(`/host/events/${id}/edit`);
    expect(location.searchParams.get(SAID_PARAM)).toMatch(/^Saved\. Photos are now kept until .+\.$/);
    expect(cookie).toBeNull();
  });

  it("is the usual one, with no expiry date, when only the name changes", async () => {
    const date = dayFromNow(10);
    const id = await insertEvent(date, Date.now(), daysAfter(date, 30));
    const { location, cookie } = await save(id, { name: "Renamed", date });
    expect(location.search).toBe("");
    expect(cookie).toContain("host_saved=details");
  });

  it("is the usual one when a new date leaves the expiry where it was", async () => {
    const created = Date.now() - 62 * DAY;
    const id = await insertEvent(dayFromNow(-61), created, created + 90 * DAY);
    const { location } = await save(id, { date: dayFromNow(-60) });
    expect(await storedExpiry(id)).toBe(created + 90 * DAY);
    expect(location.search).toBe("");
  });
});
