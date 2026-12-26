import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const OWNER = "session=s-rename-owner";
const OTHER = "session=s-rename-other";
const TOKEN = "d7".repeat(16);
const CREATED_AT = Date.now();
const EXPIRES_AT = CREATED_AT + 30 * 86_400_000;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function setup() {
  for (const [token, email] of [["s-rename-owner", "owner@example.com"], ["s-rename-other", "other@example.com"]] as const) {
    await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash(token), email, Date.now() + 3600_000)
      .run();
  }
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(share_token) DO UPDATE SET name = 'Wedng', event_date = '2026-06-01' RETURNING id",
  )
    .bind("owner@example.com", "Wedng", "2026-06-01", TOKEN, CREATED_AT, EXPIRES_AT)
    .first<{ id: number }>();
  return row!.id;
}

function post(id: number, cookie: string, body: string) {
  return exports.default.fetch(`${ORIGIN}/host/events/${id}/details`, {
    method: "POST",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body,
    redirect: "manual",
  });
}

const stored = (id: number) => env.DB.prepare("SELECT name, event_date, expires_at FROM events WHERE id = ?").bind(id).first();

describe("renaming an event", () => {
  it("lets the host change the name and date, without moving an expiry that counts from creation", async () => {
    const id = await setup();
    const res = await post(id, OWNER, "name=Wedding&date=2026-07-04");
    expect(res.status).toBe(303);
    expect(await stored(id)).toEqual({ name: "Wedding", event_date: "2026-07-04", expires_at: EXPIRES_AT });
    const page = await (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: OWNER } })).text();
    expect(page).toContain("Wedding");
    expect(page).toContain('value="2026-07-04"');
  });

  it("refuses another host", async () => {
    const id = await setup();
    expect((await post(id, OTHER, "name=Hacked&date=2026-07-04")).status).toBe(404);
    expect(await stored(id)).toEqual({ name: "Wedng", event_date: "2026-06-01", expires_at: EXPIRES_AT });
  });

  it("rejects an empty name and a bad date", async () => {
    const id = await setup();
    expect((await post(id, OWNER, "name=%20&date=2026-07-04")).status).toBe(400);
    expect((await post(id, OWNER, "name=Wedding&date=2026-02-31")).status).toBe(400);
    expect(await stored(id)).toEqual({ name: "Wedng", event_date: "2026-06-01", expires_at: EXPIRES_AT });
  });
});
