import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;
const ORIGIN = "https://example.com";
const HOST = "extended-warnings@example.com";

type Mail = { subject: string; text: string };

let mails: Mail[];
beforeEach(() => {
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String(init!.body)) as Mail);
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(plan: string, created: number, expires: number): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', '2027-01-15', ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, crypto.randomUUID(), created, expires, plan)
    .first<{ id: number }>();
  return row!.id;
}

async function extend(id: number): Promise<void> {
  const session = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(session), HOST, Date.now() + DAY).run();
  const response = await exports.default.fetch(`${ORIGIN}/host/events/${id}/extend`, { method: "POST", headers: { cookie: `session=${session}` }, redirect: "manual" });
  expect(response.status).toBe(303);
}

async function isDeleted(id: number): Promise<boolean> {
  return (await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(id).first()) === null;
}

describe("an event extended after its warnings", () => {
  it.each([
    ["before_pricing", 7, 2],
    ["guests_25", 30, 10],
  ] as const)("is warned about again before the new date: %s plan, %i and %i days before", async (plan, first, second) => {
    const created = Date.now();
    const expires = created + 90 * DAY;
    const id = await makeEvent(plan, created, expires);
    await runExpiry(env, expires - first * DAY);
    await runExpiry(env, expires - second * DAY);
    expect(mails).toHaveLength(2);
    expect(mails[1]!.text).toContain("You can extend it once by another 30 days.");

    await extend(id);
    const newExpires = expires + 30 * DAY;
    await runExpiry(env, newExpires - (first + 1) * DAY);
    expect(mails).toHaveLength(2);
    await runExpiry(env, newExpires - first * DAY);
    expect(mails).toHaveLength(3);
    await runExpiry(env, newExpires - second * DAY);
    expect(mails).toHaveLength(4);
    expect(await isDeleted(id)).toBe(false);

    await runExpiry(env, newExpires);
    expect(await isDeleted(id)).toBe(true);
  });

  it("is told to download its photos, not to extend again", async () => {
    const created = Date.now();
    const id = await makeEvent("guests_25", created, created + 90 * DAY);
    await extend(id);
    await runExpiry(env, created + 90 * DAY);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("You have already extended it");
    expect(mails[0]!.text).toContain("/download/");
    expect(mails[0]!.text).not.toMatch(/extend it once|Extend the event/);
  });
});
