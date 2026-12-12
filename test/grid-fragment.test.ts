import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "7".repeat(32);

describe("grid fragment", () => {
  it("returns only the chips and the tiles for the asked view", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
      .run();
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
    for (const [id, guest, at] of [["7-a", "Ann", 1000], ["7-b", "Bob", 2000]] as const) {
      await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, 'image/jpeg', ?)")
        .bind(id, event!.id, guest, at)
        .run();
    }

    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1&by=Ann&sort=oldest`, { headers: { cookie: "guest_name=Zoe" } });
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).not.toContain("<html");
    expect(body).toContain('data-clear="by"');
    expect(body).toContain('data-clear="sort"');
    expect(body).toContain("photos/7-a/thumb");
    expect(body).toMatch(/<img src="[^"]*photos\/7-a\/thumb"[^>]*decoding="async"/);
    expect(body).not.toContain("photos/7-b/thumb");
  });

  it("is not available for an unknown event", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${"0".repeat(32)}?fragment=1`);
    expect(res.status).toBe(404);
  });
});
