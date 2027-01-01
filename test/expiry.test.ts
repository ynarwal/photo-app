import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.restoreAllMocks());

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(host: string, token: string, createdAt: number) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, ?, 'guests_25') RETURNING id",
  )
    .bind(host, token, createdAt, createdAt + 90 * DAY)
    .first<{ id: number }>();
  return row!.id;
}

const extend = (id: number, cookie: string) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/extend`, { method: "POST", headers: { cookie }, redirect: "manual" });

describe("expiry", () => {
  it("stores 30 days after the event, or after creation when that is later, and shows it on /host and the event page", async () => {
    const cookie = await signIn("exp1@example.com", "tok-exp-1");
    await exports.default.fetch(`${ORIGIN}/host`, {
      method: "POST",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name: "New", date: "2027-01-01" }),
      redirect: "manual",
    });
    const row = await env.DB.prepare("SELECT expires_at, created_at, share_token FROM events WHERE host_email = ?")
      .bind("exp1@example.com")
      .first<{ expires_at: number; created_at: number; share_token: string }>();
    const expires = Math.max(row!.created_at, Date.parse("2027-01-01")) + 30 * DAY;
    expect(row!.expires_at).toBe(expires);
    const hostEvent = await env.DB.prepare("SELECT id FROM events WHERE host_email = ?").bind("exp1@example.com").first<{ id: number }>();
    expect(await (await exports.default.fetch(`${ORIGIN}/host/events/${hostEvent!.id}`, { headers: { cookie } })).text()).toContain(`${Math.floor(expires / DAY) - Math.floor(Date.now() / DAY)} days left`);
    const page = await exports.default.fetch(`${ORIGIN}/e/${row!.share_token}`, { headers: { cookie: "guest_name=Ann" } });
    expect(await page.text()).not.toContain("Expires in");
  });

  it("lets the host extend once, by 30 days", async () => {
    const cookie = await signIn("exp2@example.com", "tok-exp-2");
    const created = Date.now();
    const id = await makeEvent("exp2@example.com", "1".repeat(32), created);
    const extended = await extend(id, cookie);
    expect(extended.status).toBe(303);
    expect(extended.headers.get("location")).toBe(`/host/events/${id}`);
    const row = () => env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<{ expires_at: number }>();
    expect((await row())!.expires_at).toBe(created + 120 * DAY);
    expect((await extend(id, cookie)).status).toBe(409);
    expect((await row())!.expires_at).toBe(created + 120 * DAY);
    const other = await signIn("exp2other@example.com", "tok-exp-2b");
    expect((await extend(id, other)).status).toBe(404);
  });

  it("deletes expired events with their rows and files, and keeps live ones", async () => {
    const now = Date.now();
    const old = await makeEvent("exp3@example.com", "2".repeat(32), now - 91 * DAY);
    const live = await makeEvent("exp3@example.com", "3".repeat(32), now - 10 * DAY);
    for (const [n, id] of [old, live].entries()) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)")
        .bind(`0000000${n}-0000-0000-0000-000000000000`, id, now)
        .run();
      await env.PHOTOS.put(`events/${id}/p/original`, "x");
      await env.PHOTOS.put(`events/${id}/p/thumb`, "x");
    }
    await runExpiry(env, now);
    expect(await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(old).first()).toBeNull();
    expect(await env.DB.prepare("SELECT id FROM photos WHERE event_id = ?").bind(old).first()).toBeNull();
    expect((await env.PHOTOS.list({ prefix: `events/${old}/` })).objects).toHaveLength(0);
    expect(await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(live).first()).not.toBeNull();
    expect((await env.PHOTOS.list({ prefix: `events/${live}/` })).objects).toHaveLength(2);
  });

  it("emails a warning at 60 and 80 days, once each, with a link to extend", async () => {
    const now = Date.now();
    const id = await makeEvent("exp4@example.com", "4".repeat(32), now - 61 * DAY);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await runExpiry(env, now);
    await runExpiry(env, now);
    expect(spy).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(spy.mock.calls[0]![1]?.body));
    expect(sent.to).toBe("exp4@example.com");
    expect(sent.text).toContain("http://localhost:8787/host");

    await runExpiry(env, now + 20 * DAY);
    await runExpiry(env, now + 20 * DAY);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(await env.DB.prepare("SELECT warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first()).toMatchObject({
      warned_60_at: now,
      warned_80_at: now + 20 * DAY,
    });
  });

  it("retries a warning when the email fails", async () => {
    const now = Date.now();
    await makeEvent("exp5@example.com", "5".repeat(32), now - 61 * DAY);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("no", { status: 500 }));
    await runExpiry(env, now);
    spy.mockResolvedValue(new Response("{}", { status: 200 }));
    await runExpiry(env, now);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
