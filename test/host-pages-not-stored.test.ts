import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "b".repeat(32);
const SESSION = "not-stored-session";
const HOST = "not-stored@example.com";
let eventId = 0;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(SESSION), HOST, Date.now() + 3600_000).run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2027-06-01', ?, ?) RETURNING id")
    .bind(HOST, TOKEN, Date.now())
    .first<{ id: number }>();
  eventId = row!.id;
});

const open = (path: string, headers: Record<string, string> = {}) => exports.default.fetch(ORIGIN + path, { headers, redirect: "manual" });

describe("a page that shows a host the event's link", () => {
  it("is never stored by the browser, so Back can't bring back a revoked link", async () => {
    const event = `/host/events/${eventId}`;
    const paths = ["/host", event, `${event}/guest-page`, `${event}/settings`, `${event}/stats`, `${event}/edit`, `${event}/cards`, `/e/${TOKEN}`, `/e/${TOKEN}?preview=1`, `/e/${TOKEN}/slideshow`];
    for (const path of paths) {
      const page = await open(path, { cookie: `session=${SESSION}` });
      expect([path, page.status, page.headers.get("cache-control")]).toEqual([path, 200, "no-store"]);
      await page.body?.cancel();
    }
  });

  it("leaves a guest's page in the browser, so Back still opens it with no signal", async () => {
    const page = await open(`/e/${TOKEN}`);
    expect([page.status, page.headers.get("cache-control")]).toEqual([200, null]);
    await page.body?.cancel();
  });
});
