import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const TOKEN = "9".repeat(32);

it("tiles carry no inline load or error handlers", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('9-1', ?, 'Ann', 'image/jpeg', 1000)")
    .bind(event!.id)
    .run();

  for (const url of [`https://example.com/e/${TOKEN}`, `https://example.com/e/${TOKEN}?fragment=1`]) {
    const body = await (await exports.default.fetch(url)).text();
    expect(body).toContain("photos/9-1/thumb");
    expect(body).not.toMatch(/\sonload=/);
    expect(body).not.toMatch(/\sonerror=/);
  }
});
