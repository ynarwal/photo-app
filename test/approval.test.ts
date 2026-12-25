import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const TOKEN = "d4".repeat(16);
let uploadCount = 0;
const jpeg = (size: number) => new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" });

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

const HOST = "session=s-approval";
const GUEST = "guest_name=Ann";
const STRANGER = "guest_name=Bob";
const OWNER = `guest_name=Ann; ${await signedGuestCookie(TOKEN, "11111111-1111-1111-1111-111111111111")}`;

async function call(method: string, path: string, cookie: string, body: BodyInit | null = null) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" });
}

async function upload(cookie: string) {
  const body = new FormData();
  body.append("original", jpeg(7 + ++uploadCount));
  body.append("thumb", jpeg(3));
  const res = await call("POST", `/e/${TOKEN}/photos`, `${cookie}; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}`, body);
  return (await res.json()) as { id: string; pending: boolean };
}

async function setup() {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash("s-approval"), "approval@example.com", Date.now() + 3600_000)
    .run();
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("approval@example.com", "Party", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

const form = (body: string) => new Blob([body], { type: "application/x-www-form-urlencoded" });

describe("approval mode", () => {
  it("hides pending photos from other guests on every route until approved", async () => {
    const eventId = await setup();
    expect((await upload(GUEST)).pending).toBe(false);

    const toggle = await call("POST", `/host/events/${eventId}/approval`, HOST, form("approval=1"));
    expect(toggle.status).toBe(303);
    const photo = await upload(OWNER);
    expect(photo.pending).toBe(true);
    const owner = OWNER;

    const paths = [`thumb`, `original`, `comments`].map((p) => `/e/${TOKEN}/photos/${photo.id}/${p}`);
    for (const path of paths) {
      expect((await call("GET", path, STRANGER)).status, path).toBe(404);
      expect((await call("GET", path, HOST)).status, path).toBe(200);
      expect((await call("GET", path, owner)).status, path).toBe(200);
    }
    expect((await call("POST", `/e/${TOKEN}/photos/${photo.id}/like`, STRANGER)).status).toBe(404);

    const page = (cookie: string) => call("GET", `/e/${TOKEN}`, cookie).then((r) => r.text());
    expect(await page(STRANGER)).not.toContain(photo.id);
    expect(await page(owner)).toContain(`data-pending="1"`);
    expect(await page(owner)).toContain(photo.id);
    const zip = await (await call("GET", `/e/${TOKEN}/photos.zip`, STRANGER)).arrayBuffer();
    expect(new TextDecoder("latin1").decode(zip)).not.toContain(photo.id.slice(0, 8));
    expect(await (await call("GET", `/e/${TOKEN}/slideshow/photos`, STRANGER)).text()).not.toContain(photo.id);

    const queue = await (await call("GET", `/host/events/${eventId}`, HOST)).text();
    expect(queue).toContain("To review (1)");
    expect(queue).toContain(`class="view-pending" data-id="${photo.id}"`);
    expect(queue).toContain(`id="review-sheet"`);
    expect(queue).toContain(`id="review-delete-sheet"`);
    expect(queue).toContain(`class="danger delete-pending" data-id="${photo.id}"`);
    expect(queue).not.toContain(`<form method="post" action="/host/events/${eventId}/review/${photo.id}/delete">`);
    expect(queue).toContain(`data-action="/host/events/${eventId}/review/${photo.id}/delete"`);
    expect(queue).not.toContain(`<form method="post" id="review-delete">`);
    expect(queue).toContain(`<button type="button" id="review-delete" class="danger delete-pending">`);

    expect((await call("POST", `/host/events/${eventId}/review/${photo.id}/approve`, STRANGER)).status).toBe(302);
    expect((await call("GET", `/e/${TOKEN}/photos/${photo.id}/thumb`, STRANGER)).status).toBe(404);

    expect((await call("POST", `/host/events/${eventId}/review/${photo.id}/approve`, HOST)).status).toBe(303);
    expect((await call("GET", `/e/${TOKEN}/photos/${photo.id}/thumb`, STRANGER)).status).toBe(200);
    expect(await page(STRANGER)).toContain(photo.id);
    expect(await page(STRANGER)).not.toContain(`data-pending="1"`);
    expect(await (await call("GET", `/e/${TOKEN}/slideshow/photos`, STRANGER)).text()).toContain(photo.id);
    const approvedZip = await (await call("GET", `/e/${TOKEN}/photos.zip`, STRANGER)).arrayBuffer();
    expect(new TextDecoder("latin1").decode(approvedZip)).toContain(photo.id.slice(0, 8));
  });

  it("lets the host approve all and delete pending photos, and trusts the host's own uploads", async () => {
    const eventId = (await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>())!.id;
    const a = await upload(GUEST);
    const b = await upload(GUEST);
    const c = await upload(GUEST);
    expect([a, b, c].every((p) => p.pending)).toBe(true);
    expect((await upload(HOST)).pending).toBe(false);

    expect((await call("POST", `/host/events/${eventId}/review/${c.id}/delete`, HOST)).status).toBe(303);
    expect(await env.DB.prepare("SELECT id FROM photos WHERE id = ?").bind(c.id).first()).toBeNull();
    expect(await env.PHOTOS.head(`events/${eventId}/${c.id}/original`)).toBeNull();
    expect((await call("POST", `/host/events/${eventId}/review/all/delete`, HOST)).status).toBe(404);

    expect((await call("POST", `/host/events/${eventId}/review/all/approve`, HOST)).status).toBe(303);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ? AND approved = 0").bind(eventId).first<{ n: number }>();
    expect(left!.n).toBe(0);
    expect((await call("GET", `/e/${TOKEN}/photos/${a.id}/thumb`, STRANGER)).status).toBe(200);
  });

  it("is off by default and can be switched off", async () => {
    const eventId = (await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(TOKEN).first<{ id: number }>())!.id;
    await call("POST", `/host/events/${eventId}/approval`, HOST, form(""));
    expect((await upload(GUEST)).pending).toBe(false);
    const fresh = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING approval_required AS r")
      .bind("x@example.com", "New", "2026-06-01", "e5".repeat(16), Date.now())
      .first<{ r: number }>();
    expect(fresh!.r).toBe(0);
  });
});
