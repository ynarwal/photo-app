import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);

it("tiles carry data-w and data-h only when the size is known", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  const insert = "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, width, height) VALUES (?, ?, 'Ann', 'image/jpeg', ?, ?, ?)";
  await env.DB.prepare(insert).bind("sized-photo", event!.id, 2000, 4000, 3000).run();
  await env.DB.prepare(insert).bind("plain-photo", event!.id, 1000, null, null).run();

  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}?fragment=1`, { headers: { cookie: "guest_name=Zoe" } });
  const body = await res.text();

  expect(body).toMatch(/data-id="sized-photo"[^>]*data-w="4000" data-h="3000"/);
  const plain = body.match(/<button[^>]*data-id="plain-photo"[^>]*>/)![0];
  expect(plain).not.toContain("data-w");
  expect(plain).not.toContain("data-h");
});
