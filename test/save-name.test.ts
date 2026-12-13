import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const PHOTO_ID = "3f9a01bc-aaaa-bbbb-cccc-dddddddddddd";

it("puts the saved file name on each tile, so saving can use the same original URL as sharing", async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("save-name@example.com", "Beach Day", "2026-06-01", "c9c9c9c9c9c9c9c9c9c9c9c9c9c9c9c9", Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO_ID, event!.id, "Cleo", "image/png", Date.now())
    .run();

  const response = await exports.default.fetch(`${ORIGIN}/e/c9c9c9c9c9c9c9c9c9c9c9c9c9c9c9c9`, { headers: { cookie: "guest_name=Cleo" } });
  const html = await response.text();

  expect(html).toContain('data-save-name="beach-day-3f9a01bc.png"');
});
