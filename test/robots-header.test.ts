import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const HOST = "noindex-host@example.com";
const TOKEN = "a1".repeat(16);
const PHOTO_ID = "55555555-5555-5555-5555-555555555555";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(): Promise<string> {
  const token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(token), HOST, Date.now() + 3600_000).run();
  return `session=${token}`;
}

async function makeEventWithPhoto(): Promise<number> {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Noindex', '2026-06-01', ?, ?) RETURNING id")
    .bind(HOST, TOKEN, Date.now())
    .first<{ id: number }>();
  const eventId = event!.id;
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Zoe', 'image/png', ?)").bind(PHOTO_ID, eventId, Date.now()).run();
  for (const kind of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${eventId}/${PHOTO_ID}/${kind}`, kind);
  return eventId;
}

async function robotsTag(path: string, cookie = ""): Promise<string | null> {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual", headers: cookie ? { cookie } : {} });
  await response.arrayBuffer();
  return response.headers.get("x-robots-tag");
}

it("tells search engines not to index any event or host response", async () => {
  const eventId = await makeEventWithPhoto();
  const cookie = await signIn();
  const eventPaths = [
    `/e/${TOKEN}`,
    `/e/${TOKEN}/photos/${PHOTO_ID}/original`,
    `/e/${TOKEN}/photos/${PHOTO_ID}/thumb`,
    `/e/${TOKEN}/photos.zip`,
    `/e/${TOKEN}/slideshow`,
    `/e/${TOKEN}/guestbook`,
    `/e/${TOKEN}/no-such-page`,
    `/e/${"0".repeat(32)}`,
    `/i/${"0".repeat(32)}`,
    `/download/${"0".repeat(32)}.zip`,
  ];
  for (const path of eventPaths) expect(await robotsTag(path), path).toContain("noindex");
  const hostPaths = ["/host", `/host/events/${eventId}`, `/host/events/${eventId}/cover-photos`, "/host/events/new", "/login", "/admin"];
  for (const path of hostPaths) expect(await robotsTag(path, cookie), path).toContain("noindex");
  expect(await robotsTag("/host"), "/host signed out").toContain("noindex");
});

it("lets search engines index the public pages", async () => {
  for (const path of ["/", "/pricing", "/gift", "/privacy", "/terms"]) expect(await robotsTag(path), path).toBeNull();
});
