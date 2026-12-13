import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f".repeat(32);

it("tiles show the taken time when known and the upload time otherwise", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  const insert = "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, taken_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?)";
  await env.DB.prepare(insert).bind("taken-photo", event!.id, 5000, 1234).run();
  await env.DB.prepare(insert).bind("untimed-photo", event!.id, 6000, null).run();

  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1`, { headers: { cookie: "guest_name=Zoe" } });
  const body = await res.text();

  expect(body.match(/<button[^>]*data-id="taken-photo"[^>]*>/)![0]).toContain('data-at="1234"');
  expect(body.match(/<button[^>]*data-id="untimed-photo"[^>]*>/)![0]).toContain('data-at="6000"');
});
