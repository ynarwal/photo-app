import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { toHex } from "../src/core/event";

const HOST_EMAIL = "clip-review@example.com";
const SESSION = "clip-review-session";

it("shows the host which photos to review are videos, with a player to watch them", async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + 3600_000).run();
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, approval_required) VALUES (?, 'Party', '2026-06-01', ?, ?, 'guests_25', 1) RETURNING id")
    .bind(HOST_EMAIL, "c7".repeat(16), Date.now())
    .first<{ id: number }>();
  const add = (id: string, name: string, durationMs: number | null) =>
    env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, duration_ms) VALUES (?, ?, ?, 'video/mp4', 1, 0, ?)").bind(id, event!.id, name, durationMs).run();
  await add("11111111-0000-0000-0000-00000000c7c7", "Ann", 12_000);
  await add("22222222-0000-0000-0000-00000000c7c7", "Bob", null);

  const html = await (await exports.default.fetch(`https://example.com/host/events/${event!.id}`, { headers: { cookie: `session=${SESSION}` } })).text();
  expect(html).toContain('data-clip="12000" aria-label="View video by Ann"');
  expect(html).toContain("<small>Video, 0:12</small>");
  expect(html).toContain('aria-label="Delete video by Ann"');
  expect(html).toContain('aria-label="Approve video by Ann"');
  expect(html).toContain('aria-label="View photo by Bob"');
  expect(html).toContain('aria-label="Delete photo by Bob"');
  expect(html).toContain('aria-label="Approve photo by Bob"');
  expect(html).toContain('<video id="review-clip" controls');
});
