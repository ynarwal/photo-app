import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { textWithCss } from "./stylesheet";

const HOST = "photos-only@example.com";
const TOKEN = "f0".repeat(16);
let eventId = 0;

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("photos-only"), HOST, Date.now() + 3600_000).run();
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, 'guests_25') RETURNING id")
    .bind(HOST, TOKEN, Date.now())
    .first<{ id: number }>();
  eventId = event!.id;
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', 1)").bind(crypto.randomUUID(), eventId).run();
});

it.each([
  ["the event page", () => `/e/${TOKEN}`],
  ["the slideshow", () => `/e/${TOKEN}/slideshow`],
  ["the host's event page", () => `/host/events/${eventId}`],
  ["the host's settings", () => `/host/events/${eventId}/settings`],
  ["the edit page", () => `/host/events/${eventId}/edit`],
  ["the pricing page", () => "/pricing"],
  ["the privacy page", () => "/privacy"],
])("%s says nothing about videos", async (_, path) => {
  const response = await exports.default.fetch(`https://example.com${path()}`, { headers: { cookie: "session=photos-only" } });
  expect(response.status).toBe(200);
  expect(await textWithCss(response)).not.toMatch(/video|clip-mark/i);
});
