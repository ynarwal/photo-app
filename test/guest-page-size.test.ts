import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "b".repeat(32);
const PHOTO_COUNT = 120;
// 139,717 bytes on 2026-12-14, plus 10%.
const HTML_BUDGET_BYTES = 153_700;

it("keeps the guest page with 120 photos under its HTML budget", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>();
  const insert = "INSERT INTO photos (id, event_id, guest_name, content_type, created_at, width, height) VALUES (?, ?, ?, 'image/jpeg', ?, 4000, 3000)";
  const inserts = [];
  for (let i = 1; i <= PHOTO_COUNT; i++) {
    const id = crypto.randomUUID();
    inserts.push(env.DB.prepare(insert).bind(id, event!.id, `Guest ${i % 12}`, Date.now() - i * 60_000));
    inserts.push(env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Bob', 1)").bind(id));
  }
  await env.DB.batch(inserts);

  const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: "guest_name=Zoe" } });
  const html = await res.text();
  const bytes = new TextEncoder().encode(html).length;

  expect(html.split("<figure").length - 1).toBe(PHOTO_COUNT);
  expect(bytes).toBeLessThanOrEqual(HTML_BUDGET_BYTES);
});
