import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const DAY = 24 * 60 * 60 * 1000;
const HOST = "kept@example.com";

afterEach(() => vi.restoreAllMocks());

async function signIn(): Promise<string> {
  const token = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  return `session=${token}`;
}

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const thirtyDaysAfter = (date: string) => Date.parse(`${date}T00:00:00Z`) + 30 * DAY;

const post = (path: string, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie }, body: new URLSearchParams(fields), redirect: "manual" });

async function create(cookie: string, date: string): Promise<number> {
  const res = await post("/host", cookie, { name: "Wedding", date });
  expect(res.status).toBe(303);
  return Number(res.headers.get("location")!.split("/").pop());
}

type Kept = { created_at: number; expires_at: number; warned_60_at: number | null; warned_80_at: number | null };
const kept = async (id: number) => (await env.DB.prepare("SELECT created_at, expires_at, warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first<Kept>())!;

async function insertEvent(date: string, createdAt: number, expiresAt: number | null): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, warned_60_at, warned_80_at) VALUES (?, 'Older', ?, ?, ?, ?, 1, 1) RETURNING id",
  )
    .bind(HOST, date, crypto.randomUUID().replace(/-/g, ""), createdAt, expiresAt)
    .first<{ id: number }>();
  return row!.id;
}

describe("how long an event is kept for its date", () => {
  it("keeps an event made six months ahead until 30 days after its date", async () => {
    const date = dayFromNow(180);
    const id = await create(await signIn(), date);
    expect((await kept(id)).expires_at).toBe(thirtyDaysAfter(date));
  });

  it("keeps the usual 30 days from creation when that is later, or when the date is over two years ahead", async () => {
    const cookie = await signIn();
    for (const date of [dayFromNow(-10), dayFromNow(-400), dayFromNow(800)]) {
      const row = await kept(await create(cookie, date));
      expect(row.expires_at, date).toBe(row.created_at + 30 * DAY);
    }
  });

  it("moves the expiry with the date, out or in, and warns again before the new one", async () => {
    const cookie = await signIn();
    const id = await create(cookie, dayFromNow(10));
    await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 1 WHERE id = ?").bind(id).run();

    const later = dayFromNow(300);
    expect((await post(`/host/events/${id}/details`, cookie, { name: "Wedding", date: later })).status).toBe(303);
    expect(await kept(id)).toMatchObject({ expires_at: thirtyDaysAfter(later), warned_60_at: null, warned_80_at: null });

    await env.DB.prepare("UPDATE events SET warned_60_at = 2 WHERE id = ?").bind(id).run();
    const sooner = dayFromNow(5);
    await post(`/host/events/${id}/details`, cookie, { name: "Wedding", date: sooner });
    expect(await kept(id)).toMatchObject({ expires_at: thirtyDaysAfter(sooner), warned_60_at: null });
  });

  it("adds the full 30 days when the host extends an event kept for its date", async () => {
    const cookie = await signIn();
    const date = dayFromNow(300);
    const id = await create(cookie, date);
    await env.DB.prepare("UPDATE events SET plan = 'guests_25' WHERE id = ?").bind(id).run();
    expect((await post(`/host/events/${id}/extend`, cookie, {})).status).toBe(303);
    expect((await kept(id)).expires_at).toBe(thirtyDaysAfter(date) + 30 * DAY);
  });

  it("doesn't touch another event when one event's date changes", async () => {
    const cookie = await signIn();
    const id = await create(cookie, dayFromNow(10));
    const createdAt = Date.now();
    const other = await insertEvent(dayFromNow(300), createdAt, createdAt + 90 * DAY);
    await post(`/host/events/${id}/details`, cookie, { name: "Wedding", date: dayFromNow(200) });
    expect((await kept(other)).expires_at).toBe(createdAt + 90 * DAY);
  });

  it("saves events made before this rule each night, before it deletes or warns", async () => {
    const emails = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
    const date = dayFromNow(60);
    const createdAt = Date.now() - 100 * DAY;
    const expired = await insertEvent(date, createdAt, createdAt + 90 * DAY);
    const withoutExpiry = await insertEvent(date, createdAt, null);
    const over = await insertEvent(dayFromNow(-50), createdAt, createdAt + 90 * DAY);

    await runExpiry(env);

    for (const id of [expired, withoutExpiry]) expect(await kept(id)).toMatchObject({ expires_at: thirtyDaysAfter(date), warned_60_at: null, warned_80_at: null });
    expect(await kept(over)).toBeNull();
    expect(emails).not.toHaveBeenCalled();
  });

  it("tells the host when a new date changes the expiry", async () => {
    const cookie = await signIn();
    const id = await create(cookie, dayFromNow(10));
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}/settings`, { headers: { cookie } })).text();
    expect(page).toContain("The expiry date moves with the event’s last day, earlier or later. It is never brought forward to less than 30 days from today.");
  });

  it("says so on the home page, the pricing page and the privacy page", async () => {
    const read = async (path: string) => (await (await exports.default.fetch(`${ORIGIN}${path}`)).text()).replace(/\s+/g, " ");
    expect(await read("/")).toContain("up to two years ahead: the days an event is kept only start after its last day.");
    expect(await read("/pricing")).toContain("Make the event up to two years ahead. The days it’s kept only start after its last day, on either plan.");
    expect(await read("/privacy")).toContain("The days count from when the event was created if that is later, or if its date is more than two years ahead.");
    expect(await read("/privacy")).toContain("or the whole event and its photos from the event’s settings");
  });
});
