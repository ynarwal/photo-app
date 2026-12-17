import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f0".repeat(16);
const EVENT_NAME = "Offline Secret Wedding";

describe("offline page", () => {
  it("shows the band, the offline message and the upload promise", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/offline`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('<header class="band"><span class="wordmark">localhost</span></header>');
    expect(body).toContain("You’re offline");
    expect(body).toContain("Your photos will upload when you’re back online");
  });

  it("contains no event name or photo URL, even when events exist", async () => {
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("offline@example.com", EVENT_NAME, "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("ffffffff-0000-0000-0000-000000000001", row!.id, "Ann", "image/jpeg", Date.now())
      .run();
    const body = await (await exports.default.fetch(`${ORIGIN}/offline`)).text();
    expect(body).not.toContain(EVENT_NAME);
    expect(body).not.toContain(TOKEN);
    expect(body).not.toMatch(/\/photos\/|<img/);
  });

  it("is served by a worker that falls back to it only for page loads", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/sw.js`);
    expect(res.headers.get("content-type")).toContain("javascript");
    const script = await res.text();
    expect(script).toContain('cache.add("/offline")');
    expect(script).toContain('"navigate"');
  });

  it("is registered from the event page", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("offline@example.com", EVENT_NAME, "2026-06-01", TOKEN, Date.now())
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`);
    const page = await res.text();
    const src = /<script type="module" src="(\/assets\/offline\.[0-9a-f]+\.js)">/.exec(page)?.[1];
    expect(src).toBeDefined();
    const script = await (await exports.default.fetch(`${ORIGIN}${src}`)).text();
    expect(script).toContain("serviceWorker.register(\"/sw.js\")");
  });
});
